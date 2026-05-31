// Content script — Fiverr gig DETAIL page scraper.
// Runs on /{seller}/{gig-slug} pages. Skips obvious non-gig paths via manifest exclude_matches.
(function () {
  if (window.__fiverrDetailLoaded) return;
  window.__fiverrDetailLoaded = true;

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }

  // Confirm this is actually a gig detail page (not seller profile or other)
  function isGigDetailPage() {
    const path = location.pathname.split('/').filter(Boolean);
    if (path.length !== 2) return false;
    const slug = path[1];
    if (!slug.includes('-') && slug.length < 12) return false;
    // Must have an H1 and a price-like text
    if (!document.querySelector('h1')) return false;
    const body = document.body && document.body.innerText || '';
    if (!/(US\s*\$|\$|€|£)\s*\d/.test(body)) return false;
    return true;
  }

  function isBlocked() {
    const t = (document.title || '').toLowerCase();
    if (t.includes('just a moment') || t.includes('attention required') || t.includes('press & hold') || t.includes('access denied') || t.includes('too many requests')) return true;
    if (document.querySelector('#cf-challenge-stage, iframe[src*="challenges.cloudflare.com"], iframe[src*="perimeterx"], #px-captcha')) return true;
    return false;
  }
  function blockedReason() {
    const t = (document.title || '').toLowerCase();
    if (t.includes('press & hold')) return 'blocked-perimeterx';
    if (document.querySelector('iframe[src*="challenges.cloudflare.com"]')) return 'blocked-cloudflare';
    if (document.querySelector('#px-captcha')) return 'blocked-perimeterx';
    if (t.includes('too many requests')) return 'blocked-rate-limit';
    return 'blocked-unknown';
  }

  function txtAll() { return (document.body && document.body.innerText) || ''; }

  // ---------------- Scraper ----------------
  function getGigId() {
    // Look for gig_id in meta, data-attrs, or URL hash
    const meta = document.querySelector('meta[name="gig-id"], meta[property*="gig:id"]');
    if (meta) return meta.getAttribute('content');
    const dataEl = document.querySelector('[data-gig-id]');
    if (dataEl) return dataEl.getAttribute('data-gig-id');
    const m = document.documentElement.innerHTML.match(/"gig(?:_)?[Ii]d"\s*:\s*"?(\d{6,})"?/);
    return m ? m[1] : '';
  }

  function getTitle() {
    const h1 = document.querySelector('h1');
    return h1 ? (h1.innerText || '').trim().slice(0, 300) : '';
  }

  function getSellerFromUrl() {
    const segs = location.pathname.split('/').filter(Boolean);
    return segs[0] || '';
  }

  function getSellerBlock() {
    // Section containing "About the seller" or "Meet" or seller card
    const headings = Array.from(document.querySelectorAll('h2, h3, h4'));
    for (const h of headings) {
      const t = (h.innerText || '').toLowerCase();
      if (t.includes('about the seller') || t.includes('about me') || t.startsWith('meet ')) {
        return h.closest('section, div[class*="seller" i], div') || h.parentElement;
      }
    }
    // Fallback: find element with "Member since" text
    const all = document.querySelectorAll('div, section');
    for (const el of all) {
      const t = (el.innerText || '');
      if (t.length > 60 && t.length < 2000 && /member since/i.test(t) && /from/i.test(t)) {
        return el;
      }
    }
    return null;
  }

  function extractSellerProfile() {
    const out = {
      seller_name: '',
      seller_level: '',
      seller_country: '',
      seller_languages: '',
      seller_response_time: '',
      seller_member_since: '',
      seller_last_delivery: '',
      seller_avg_rating: '',
      seller_total_reviews: ''
    };
    const block = getSellerBlock();
    const txt = block ? (block.innerText || '') : txtAll();

    // Name: h2/h3 inside block, or from URL slug
    if (block) {
      const nameEl = block.querySelector('h2, h3, h4, [class*="name" i] a, a[href^="/"]:not([href*="?"])');
      if (nameEl) out.seller_name = (nameEl.innerText || '').trim().split('\n')[0].slice(0, 80);
    }
    if (!out.seller_name) {
      const slug = getSellerFromUrl();
      out.seller_name = slug;
    }

    // Level
    const lvlMatch = txt.match(/(Top Rated Plus|Top Rated Seller|Top Rated|Level 2|Level 1|Pro Verified|Pro|Seller Plus|New Seller)/i);
    if (lvlMatch) out.seller_level = lvlMatch[1];

    // Country: "From X" or country emoji line
    const countryMatch = txt.match(/From\s+([A-Z][A-Za-z\s\.]{2,30})(?:\n|$)/);
    if (countryMatch) out.seller_country = countryMatch[1].trim();

    // Languages
    const langMatch = txt.match(/Languages?\s*[:\n]\s*([A-Za-z, ()]+?)(?:\n|Last|Avg|Member|Response)/i);
    if (langMatch) out.seller_languages = langMatch[1].trim().slice(0, 200);

    // Response time
    const respMatch = txt.match(/Avg\.?\s*response\s+time\s*[:\n]\s*([\w\s]+?)(?:\n|Last|Member)/i);
    if (respMatch) out.seller_response_time = respMatch[1].trim().slice(0, 60);

    // Member since
    const memMatch = txt.match(/Member since\s*[:\n]\s*([A-Za-z]{3,9}\s+\d{4})/i);
    if (memMatch) out.seller_member_since = memMatch[1];

    // Last delivery
    const lastMatch = txt.match(/Last delivery\s*[:\n]\s*([\w\s]+?)(?:\n|Avg|Response|Member)/i);
    if (lastMatch) out.seller_last_delivery = lastMatch[1].trim().slice(0, 60);

    // Seller rating (often near name)
    const sellerRating = txt.match(/^\s*([0-9]\.[0-9])\s*\(([0-9.,k]+)\)/m);
    if (sellerRating) {
      out.seller_avg_rating = sellerRating[1];
      out.seller_total_reviews = sellerRating[2];
    }

    return out;
  }

  function extractPackages() {
    // Fiverr shows 3 pricing tiers. Find by tab text "Basic" "Standard" "Premium"
    const out = {
      basic_name: '', basic_price_usd: '', basic_delivery_days: '', basic_revisions: '', basic_features: '',
      standard_name: '', standard_price_usd: '', standard_delivery_days: '', standard_revisions: '', standard_features: '',
      premium_name: '', premium_price_usd: '', premium_delivery_days: '', premium_revisions: '', premium_features: '',
      has_packages: 0
    };

    // Find package container — heading or button matching tier names
    const tierLabels = ['BASIC', 'STANDARD', 'PREMIUM'];
    const blocks = {};
    const allEls = document.querySelectorAll('button, h2, h3, h4, div, span');
    for (const el of allEls) {
      const t = (el.innerText || '').trim().toUpperCase().split('\n')[0];
      for (const tier of tierLabels) {
        if (t === tier || t.startsWith(tier + ' ')) {
          // climb to nearest container that has full tier panel
          let p = el;
          for (let i = 0; i < 8 && p; i++) {
            const txt = p.innerText || '';
            if (/(\$|€|£)\s*\d/.test(txt) && /(Day|Days)\s+Delivery/i.test(txt)) {
              if (!blocks[tier] || (p.innerText || '').length < (blocks[tier].innerText || '').length) {
                blocks[tier] = p;
              }
              break;
            }
            p = p.parentElement;
          }
        }
      }
    }

    function parseTier(el) {
      if (!el) return null;
      const txt = el.innerText || '';
      const out = {};
      const priceM = txt.match(/(US\s*\$|\$|€|£)\s*([\d,]+)/);
      if (priceM) out.price = priceM[2].replace(/,/g, '');
      const delM = txt.match(/(\d+)\s+(Day|Days)\s+Delivery/i);
      if (delM) out.delivery = delM[1];
      const revM = txt.match(/(\d+|Unlimited)\s+Revisions?/i);
      if (revM) out.revisions = revM[1];
      // Features = bullet text after delivery/revisions
      const lines = txt.split('\n').map((s) => s.trim()).filter(Boolean);
      const feats = lines.filter((l) => l.length > 3 && l.length < 120 && !/\$|delivery|revisions?|order now|continue|select/i.test(l));
      out.features = feats.slice(0, 15).join(' | ');
      return out;
    }

    const basic = parseTier(blocks.BASIC);
    const std = parseTier(blocks.STANDARD);
    const prem = parseTier(blocks.PREMIUM);
    if (basic) {
      out.basic_name = 'Basic'; out.basic_price_usd = basic.price || ''; out.basic_delivery_days = basic.delivery || ''; out.basic_revisions = basic.revisions || ''; out.basic_features = basic.features || '';
    }
    if (std) {
      out.standard_name = 'Standard'; out.standard_price_usd = std.price || ''; out.standard_delivery_days = std.delivery || ''; out.standard_revisions = std.revisions || ''; out.standard_features = std.features || '';
    }
    if (prem) {
      out.premium_name = 'Premium'; out.premium_price_usd = prem.price || ''; out.premium_delivery_days = prem.delivery || ''; out.premium_revisions = prem.revisions || ''; out.premium_features = prem.features || '';
    }
    out.has_packages = (basic || std || prem) ? 1 : 0;

    // Fallback: single-package gig — find "From $X" + delivery in main column
    if (!out.has_packages) {
      const body = txtAll();
      const pM = body.match(/(From\s+)?(US\s*\$|\$|€|£)\s*([\d,]+)/);
      const dM = body.match(/(\d+)\s+(Day|Days)\s+Delivery/i);
      const rM = body.match(/(\d+|Unlimited)\s+Revisions?/i);
      if (pM) out.basic_price_usd = pM[3].replace(/,/g, '');
      if (dM) out.basic_delivery_days = dM[1];
      if (rM) out.basic_revisions = rM[1];
    }

    return out;
  }

  function extractDescription() {
    // Look for heading "About this gig" or longest text block
    const headings = Array.from(document.querySelectorAll('h2, h3'));
    for (const h of headings) {
      const t = (h.innerText || '').toLowerCase();
      if (t.includes('about this gig') || t.includes('about the gig') || t === 'description') {
        const sib = h.nextElementSibling;
        if (sib) return (sib.innerText || '').trim().slice(0, 5000);
        const p = h.parentElement;
        if (p) {
          const idx = Array.from(p.children).indexOf(h);
          if (idx >= 0 && p.children[idx + 1]) return (p.children[idx + 1].innerText || '').trim().slice(0, 5000);
        }
      }
    }
    // Fallback: longest <p> or <div> with > 200 chars
    let best = '';
    document.querySelectorAll('p, div').forEach((el) => {
      const t = (el.innerText || '').trim();
      if (t.length > best.length && t.length > 200 && t.length < 8000 && el.children.length < 12) {
        best = t;
      }
    });
    return best.slice(0, 5000);
  }

  function extractFAQ() {
    const headings = Array.from(document.querySelectorAll('h2, h3, h4'));
    for (const h of headings) {
      const t = (h.innerText || '').toLowerCase();
      if (t.includes('faq') || t.includes('frequently asked')) {
        const block = h.parentElement || h.closest('section');
        if (block) {
          const txt = (block.innerText || '').trim();
          // strip the heading itself
          return txt.replace(/^.*?(FAQ|Frequently Asked Questions?)[:\n]?/i, '').slice(0, 3000);
        }
      }
    }
    return '';
  }

  function extractTags() {
    // Tags often appear as small chips with hrefs to /categories
    const tags = new Set();
    document.querySelectorAll('a[href*="/categories/"]').forEach((a) => {
      const t = (a.innerText || '').trim();
      if (t && t.length > 1 && t.length < 50) tags.add(t);
    });
    return Array.from(tags).slice(0, 30).join(', ');
  }

  function extractReviews() {
    const out = {
      rating: '',
      total_reviews: '',
      stars_5: '', stars_4: '', stars_3: '', stars_2: '', stars_1: '',
      recent_reviews: ''
    };
    const body = txtAll();
    // Top rating
    const mainRating = body.match(/(\d\.\d)\s*\(([0-9.,k]+)\)/);
    if (mainRating) {
      out.rating = mainRating[1];
      out.total_reviews = mainRating[2];
    }
    // Star breakdown — find "5 Stars" / "4 Stars" with number nearby
    const starM = body.match(/5 Stars?\s*\(?(\d[\d,]*)\)?[\s\S]{0,40}?4 Stars?\s*\(?(\d[\d,]*)\)?[\s\S]{0,40}?3 Stars?\s*\(?(\d[\d,]*)\)?[\s\S]{0,40}?2 Stars?\s*\(?(\d[\d,]*)\)?[\s\S]{0,40}?1 Stars?\s*\(?(\d[\d,]*)\)?/i);
    if (starM) {
      out.stars_5 = starM[1]; out.stars_4 = starM[2]; out.stars_3 = starM[3]; out.stars_2 = starM[4]; out.stars_1 = starM[5];
    }

    // Recent reviews: find reviews block, grab first 3 review texts
    const headings = Array.from(document.querySelectorAll('h2, h3'));
    let reviewsBlock = null;
    for (const h of headings) {
      const t = (h.innerText || '').toLowerCase();
      if (t.includes('reviews') && !t.includes('seller')) {
        reviewsBlock = h.parentElement || h.closest('section');
        if (reviewsBlock) break;
      }
    }
    if (reviewsBlock) {
      const reviewTexts = [];
      // crude: find blocks containing date pattern + multi-word text
      const blocks = reviewsBlock.querySelectorAll('div, article, li');
      const seen = new Set();
      for (const b of blocks) {
        const t = (b.innerText || '').trim();
        if (t.length < 40 || t.length > 800) continue;
        if (seen.has(t)) continue;
        seen.add(t);
        if (/\b(month|months|year|years|week|weeks|day|days|hours?)\s+ago\b/i.test(t)) {
          reviewTexts.push(t.replace(/\s+/g, ' '));
          if (reviewTexts.length >= 3) break;
        }
      }
      out.recent_reviews = reviewTexts.join(' ||| ').slice(0, 3000);
    }
    return out;
  }

  function extractGallery() {
    const imgs = new Set();
    document.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || img.getAttribute('data-src') || '';
      if (!src) return;
      if (!/cloudinary|fiverr-res/.test(src)) return;
      if (/avatar|profile/i.test(src)) return;
      if (img.width && img.width < 80) return;
      imgs.add(src);
    });
    const videos = new Set();
    document.querySelectorAll('video, source').forEach((v) => {
      const src = v.getAttribute('src') || '';
      if (src) videos.add(src);
    });
    return {
      image_urls: Array.from(imgs).slice(0, 5).join(' | '),
      image_count: imgs.size,
      has_video: videos.size > 0 ? 1 : 0,
      video_url: Array.from(videos)[0] || ''
    };
  }

  function extractMeta() {
    const out = { category: '', subcategory: '' };
    // Breadcrumb structure
    const crumbs = Array.from(document.querySelectorAll('a[href*="/categories/"]')).map((a) => (a.innerText || '').trim()).filter(Boolean);
    if (crumbs.length >= 1) out.category = crumbs[0];
    if (crumbs.length >= 2) out.subcategory = crumbs[1];
    return out;
  }

  function extractEngagement() {
    const body = txtAll();
    // NOTE: positive_reviews_pct removed (was a permanently-blank column).
    // Fiverr does not expose a native "positive reviews %" field; it could only be
    // derived from the 5/4/3/2/1-star breakdown in extractReviews(), and that regex
    // is an all-or-nothing 5-capture match that frequently fails — not reliable
    // enough to ship a column for. Revisit in Phase 4 if star data proves stable.
    const out = { queue_count: '', orders_in_last_30_days: '' };
    const qM = body.match(/(\d[\d,]*)\s+orders?\s+in\s+queue/i);
    if (qM) out.queue_count = qM[1].replace(/,/g, '');
    const lM = body.match(/(\d[\d,]*)\s+orders?\s+in\s+the\s+last\s+30/i);
    if (lM) out.orders_in_last_30_days = lM[1].replace(/,/g, '');
    return out;
  }

  function scrapeDetail() {
    const url = location.href.split('?')[0];
    const seller_handle = getSellerFromUrl();
    const title = getTitle();
    const gig_id = getGigId();
    const seller = extractSellerProfile();
    const pkgs = extractPackages();
    const description = extractDescription();
    const faq = extractFAQ();
    const tags = extractTags();
    const reviews = extractReviews();
    const gallery = extractGallery();
    const meta = extractMeta();
    const eng = extractEngagement();

    return {
      gig_url: url,
      gig_id,
      seller_handle,
      title,
      ...seller,
      ...pkgs,
      ...reviews,
      ...gallery,
      ...meta,
      ...eng,
      description: description.replace(/\s+/g, ' ').slice(0, 5000),
      faq: faq.replace(/\s+/g, ' ').slice(0, 3000),
      tags,
      scraped_at: new Date().toISOString()
    };
  }

  // ---------------- Scroll (lighter than SERP — detail page mostly above fold) ----------------
  async function gentleScroll() {
    const docH = () => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
    const steps = randInt(5, 8);
    for (let i = 1; i <= steps; i++) {
      window.scrollTo({ top: (docH() / steps) * i + rand(-30, 30), behavior: 'smooth' });
      await sleep(rand(600, 1300));
      if (i === Math.floor(steps / 2)) await sleep(rand(1500, 3000)); // reading pause
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    await sleep(400);
  }

  // ---------------- Auto-run handler ----------------
  async function autoRun() {
    let state;
    try { state = await chrome.runtime.sendMessage({ type: 'FVR_GET_STATE' }); } catch (e) { return; }
    if (!state || !state.detailActive || state.detailPaused) return;

    const expected = state.detailCurrent && state.detailCurrent.url;
    if (!expected) return;
    const here = location.href.split('?')[0];
    const expClean = expected.split('?')[0];
    if (here !== expClean && !here.startsWith(expClean)) {
      console.log('[FVR-detail] URL mismatch', { expected: expClean, here });
      return;
    }

    await sleep(rand(2000, 3000));
    if (isBlocked()) {
      const reason = blockedReason();
      console.warn('[FVR-detail] blocked:', reason);
      await chrome.runtime.sendMessage({ type: 'FVR_BLOCKED', reason });
      return;
    }
    if (!isGigDetailPage()) {
      console.warn('[FVR-detail] not a gig page');
      await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_RESULT', url: expected, row: null, reason: 'not-gig-page' });
      return;
    }

    await gentleScroll();
    const row = scrapeDetail();
    console.log('[FVR-detail] scraped:', row.title);
    await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_RESULT', url: expected, row });
  }

  // Expose for manual test from SERP panel
  window.__fiverrScrapeDetail = scrapeDetail;

  setTimeout(autoRun, 2200);
})();
