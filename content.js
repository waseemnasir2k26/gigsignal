// Content script — Fiverr SERP scraper + floating UI + auto-queue handler.
(function () {
  if (window.__fiverrScraperLoaded) return;
  window.__fiverrScraperLoaded = true;

  // ---------------- Helpers ----------------
  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }

  function getKeyword() {
    const url = new URL(location.href);
    return url.searchParams.get('query') || url.pathname.split('/').pop() || 'unknown';
  }
  function getPage() {
    const url = new URL(location.href);
    const p = parseInt(url.searchParams.get('page') || '1', 10);
    return isNaN(p) ? 1 : p;
  }

  // ---------------- Bot-wall detection ----------------
  function isBlocked() {
    const t = (document.title || '').toLowerCase();
    if (t.includes('just a moment') || t.includes('attention required') || t.includes('checking your browser') || t.includes('press & hold') || t.includes('access denied') || t.includes('too many requests')) return true;
    if (document.querySelector('#cf-challenge-stage, iframe[src*="challenges.cloudflare.com"], [data-translate="checking_browser"], iframe[src*="perimeterx"], #px-captcha, .px-block')) return true;
    const body = (document.body && document.body.innerText) || '';
    if (/please verify you are human|verify you are not a robot|press.*hold.*confirm/i.test(body.slice(0, 500))) return true;
    return false;
  }
  function blockedReason() {
    const t = (document.title || '').toLowerCase();
    if (t.includes('press & hold')) return 'blocked-perimeterx';
    if (document.querySelector('iframe[src*="challenges.cloudflare.com"], #cf-challenge-stage')) return 'blocked-cloudflare';
    if (document.querySelector('#px-captcha, iframe[src*="perimeterx"]')) return 'blocked-perimeterx';
    if (t.includes('too many requests')) return 'blocked-rate-limit';
    return 'blocked-unknown';
  }

  // ---------------- Scraper ----------------
  function attr(el, sel, a) {
    const n = el && el.querySelector(sel);
    return n ? n.getAttribute(a) || '' : '';
  }
  function parsePrice(s) {
    if (!s) return '';
    const m = s.replace(/,/g, '').match(/[\d.]+/);
    return m ? m[0] : '';
  }

  function detectCards() {
    // 1. Try stable selectors first
    const candidates = [
      '[data-gig-id]',
      'article[role="article"]',
      '.gig-wrapper',
      '.gig-card-layout',
      'div[class*="GigCardLayout"]',
      'div[class*="basic-gig-card"]',
      'div[class*="BasicGigCard"]'
    ];
    let cards = [];
    for (const sel of candidates) {
      const found = document.querySelectorAll(sel);
      if (found.length > cards.length) cards = Array.from(found);
    }
    if (cards.length >= 3) return cards;

    // 2. Semantic walk — Fiverr obfuscates class names (fn33511gt etc)
    // Real gig URLs: /{seller}/{gig-slug} (NOT /gigs/). Filter to those + walk to card container.
    const skipPrefixes = ['users', 'gigs', 'categories', 'support', 'help', 'inbox', 'orders', 'login', 'signup', 'pro', 'business', 'enterprise', 'logo-maker', 'search'];
    function isGigAnchor(a) {
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('/') && !href.includes('fiverr.com/')) return false;
      let path;
      try { path = new URL(href, location.origin).pathname; } catch (e) { return false; }
      const segs = path.split('/').filter(Boolean);
      if (segs.length < 2) return false;
      if (skipPrefixes.includes(segs[0].toLowerCase())) return false;
      const slug = segs[1];
      return slug && (slug.length >= 12 || slug.includes('-'));
    }
    const anchors = Array.from(document.querySelectorAll('a[href]')).filter(isGigAnchor);
    const seen = new Set();
    const found = [];

    const priceRx = /(From\s+)?(US\s*\$|\$|€|£)\s*[\d,]+/i;
    const ratingRx = /[0-9]\.[0-9]\s*\([\d.,k]+\)/i;

    function isCardLike(el) {
      if (!el || el === document.body || el === document.documentElement) return false;
      if (el.querySelector && el.querySelector('img') == null) return false;
      const txt = (el.innerText || '');
      if (txt.length < 20 || txt.length > 1500) return false;
      const hasPrice = priceRx.test(txt);
      const hasSeller = !!el.querySelector('a[href*="/"][href*="users" i], img[alt][src*="profile" i], img[alt][src*="avatar" i]') || /Level\s*[12]|Top Rated|Pro|New Seller/i.test(txt);
      const hasRating = ratingRx.test(txt);
      return hasPrice && (hasSeller || hasRating);
    }

    for (const a of anchors) {
      // Skip header/footer/nav
      if (a.closest('header, footer, nav')) continue;

      let node = a;
      let card = null;
      for (let i = 0; i < 10; i++) {
        node = node.parentElement;
        if (!node) break;
        if (isCardLike(node)) {
          // prefer the SMALLEST card-like ancestor (more precise boundary)
          card = node;
          // climb one more level only if next parent has same img count = still same card
          const next = node.parentElement;
          if (next && next.querySelectorAll('img').length === node.querySelectorAll('img').length && next.innerText.length < node.innerText.length * 1.5) {
            // same card, don't expand
          }
          break;
        }
      }
      if (card && !seen.has(card)) {
        // dedupe: if card is ancestor or descendant of already-seen, skip
        let dup = false;
        for (const s of seen) {
          if (s.contains(card) || card.contains(s)) { dup = true; break; }
        }
        if (!dup) {
          seen.add(card);
          found.push(card);
        }
      }
    }

    return found;
  }

  function detectLevel(card) {
    let level = '';
    const patterns = /^(Top Rated Plus|Top Rated Seller|Top Rated|Level 2|Level 1|Pro Verified|Pro|Seller Plus|New Seller)$/i;
    card.querySelectorAll('span, div, p').forEach((n) => {
      if (level) return;
      const t = n.innerText && n.innerText.trim();
      if (!t || t.length > 25) return;
      if (patterns.test(t)) level = t;
    });
    return level;
  }

  function detectPrice(card) {
    // Prefer dedicated price elements
    const priceSelectors = ['[class*="price" i]', '[data-qa*="price" i]', '.starting-at-price', 'span[class*="Price"]'];
    for (const sel of priceSelectors) {
      const n = card.querySelector(sel);
      if (n) {
        const t = (n.innerText || '').trim();
        if (/(US\s*\$|\$|€|£)\s*[\d,]+/i.test(t)) return { raw: t, val: parsePrice(t) };
      }
    }
    // Fallback regex scan
    let priceText = '';
    card.querySelectorAll('span, p').forEach((n) => {
      if (priceText) return;
      const t = n.innerText && n.innerText.trim();
      if (!t || t.length > 40) return;
      if (/^(From\s+)?(US\s*\$|\$|€|£)\s*[\d,]+/i.test(t)) priceText = t;
    });
    return { raw: priceText, val: parsePrice(priceText) };
  }

  function isPromoted(card) {
    if (card.getAttribute('data-impression-type') === 'paid') return true;
    if (card.querySelector('[data-impression-type="paid"]')) return true;
    if (card.querySelector('[class*="promoted" i], [class*="Promoted" i], [class*="ad-badge" i]')) return true;
    const t = (card.innerText || '').toLowerCase();
    if (/^\s*(promoted|ad|sponsored)\s/m.test(t) || /\bpromoted\b/.test(t.slice(0, 60))) return true;
    return false;
  }

  function detectDeliveryDays(card) {
    const t = card.innerText || '';
    const m = t.match(/(\d+)\s*(day|days)\s+delivery/i);
    return m ? m[1] : '';
  }

  function extractTitle(card) {
    // Title preference order: h3, h2, longest /gigs/ anchor text, longest text node
    const h = card.querySelector('h3, h2');
    if (h && h.innerText.trim().length > 8) return h.innerText.trim().split('\n')[0].slice(0, 240);

    let best = '';
    card.querySelectorAll('a[href*="/gigs/"]').forEach((a) => {
      const t = (a.innerText || '').trim().split('\n')[0];
      if (t.length > best.length && t.length < 240) best = t;
    });
    if (best.length >= 8) return best;

    // Find element matching "I will ..." pattern
    const txt = card.innerText || '';
    const m = txt.match(/I will [^\n]{8,200}/i);
    if (m) return m[0].trim().slice(0, 240);
    return best.slice(0, 240);
  }

  function extractGigUrl(card) {
    // Fiverr gig URLs = `/{seller-handle}/{gig-slug}` (2 path segments, no /gigs/ prefix).
    // Filter out category/help/users/etc paths.
    const skipPrefixes = ['users', 'gigs', 'categories', 'support', 'help', 'inbox', 'orders', 'login', 'signup', 'pro', 'business', 'enterprise', 'logo-maker', 'search'];
    const anchors = card.querySelectorAll('a[href]');
    for (const a of anchors) {
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('/') && !href.startsWith('http')) continue;
      let path;
      try { path = new URL(href, location.origin).pathname; } catch (e) { continue; }
      // Need exactly /seller/gig-slug (2 segments, no trailing path)
      const segs = path.split('/').filter(Boolean);
      if (segs.length < 2) continue;
      if (skipPrefixes.includes(segs[0].toLowerCase())) continue;
      // gig slugs are kebab-case w/ many hyphens — require slug has at least one hyphen OR length > 12
      const slug = segs[1];
      if (!slug || (slug.length < 12 && !slug.includes('-'))) continue;
      return new URL(href, location.origin).href.split('?')[0]; // strip query for dedup stability
    }
    return '';
  }

  function extractSeller(card) {
    // Try /users/ link first
    let link = card.querySelector('a[href*="/users/"]');
    let handle = '', name = '';
    if (link) {
      const href = link.getAttribute('href') || '';
      handle = href.split('/').filter(Boolean).pop();
      name = (link.innerText || '').trim();
    }
    // If no /users/ link, look for short anchor near avatar img
    if (!name) {
      const avatars = card.querySelectorAll('img');
      for (const img of avatars) {
        const w = img.width || parseInt(img.getAttribute('width') || '0', 10);
        if (w > 0 && w <= 64) {
          // likely avatar — check parent for nearby seller text
          const sib = img.closest('a, div');
          if (sib) {
            const txt = (sib.innerText || '').trim().split('\n')[0];
            if (txt.length > 1 && txt.length < 40 && !/\$/.test(txt)) {
              name = txt;
              break;
            }
          }
        }
      }
    }
    // Fallback: text node before "Ad" or before "Level" marker
    if (!name) {
      const txt = card.innerText || '';
      const m = txt.match(/^([A-Za-z][A-Za-z0-9_.\-]{2,30})\s+(Ad\s+)?(Level|Top Rated|Pro|New Seller|◆)/m);
      if (m) name = m[1].trim();
    }
    return { name, handle };
  }

  function extractPriceFromText(txt) {
    if (!txt) return { raw: '', val: '' };
    const m = txt.match(/(From\s+)?(US\s*\$|\$|€|£)\s*([\d,]+)/i);
    if (!m) return { raw: '', val: '' };
    return { raw: m[0].trim(), val: m[3].replace(/,/g, '') };
  }

  function scan(keyword, page) {
    const cards = detectCards();
    const rows = [];
    cards.forEach((card, i) => {
      const title = extractTitle(card);
      const gigUrl = extractGigUrl(card);
      const { name: sellerName, handle: sellerHandle } = extractSeller(card);
      const level = detectLevel(card);

      // Price — first try dedicated selector, fall back to container text regex
      let priceRaw = '', priceVal = '';
      const dp = detectPrice(card);
      if (dp.val) { priceRaw = dp.raw; priceVal = dp.val; }
      else {
        const pf = extractPriceFromText(card.innerText || '');
        priceRaw = pf.raw; priceVal = pf.val;
      }

      let rating = '', reviews = '';
      const txt = card.innerText || '';
      const ratingMatch = txt.match(/([0-9]\.[0-9])\s*\(([0-9.,k]+)\)/i);
      if (ratingMatch) { rating = ratingMatch[1]; reviews = ratingMatch[2]; }

      const img = attr(card, 'img', 'src') || attr(card, 'img', 'data-src');
      const promoted = isPromoted(card) || /\bAd\b/.test(txt.slice(0, 200)) ? 1 : 0;
      const isPro = /\bpro\b/i.test(level) ? 1 : 0;
      const deliveryDays = detectDeliveryDays(card);

      if (!title || title.length < 5) return;
      if (!priceVal && !gigUrl) return;

      rows.push({
        rank: i + 1,
        keyword,
        page,
        title,
        seller_name: sellerName,
        seller_handle: sellerHandle,
        level,
        is_pro: isPro,
        is_promoted: promoted,
        rating,
        reviews,
        price_usd: priceVal,
        price_raw: priceRaw,
        delivery_days: deliveryDays,
        gig_url: gigUrl,
        image: img,
        scraped_at: new Date().toISOString()
      });
    });

    // Dedupe — primary key gig_url, fallback composite (image+title+seller+price)
    const seenUrl = new Set();
    const seenComposite = new Set();
    const deduped = rows.filter((r) => {
      if (r.gig_url) {
        if (seenUrl.has(r.gig_url)) return false;
        seenUrl.add(r.gig_url);
      }
      const key = `${r.image || ''}|${r.title || ''}|${r.seller_name || ''}|${r.price_usd || ''}`;
      if (seenComposite.has(key)) return false;
      seenComposite.add(key);
      return true;
    });
    // Re-rank after dedup
    deduped.forEach((r, idx) => { r.rank = idx + 1; });
    return deduped;
  }

  // ---------------- Human-like scroll (randomized w/ backtrack) ----------------
  async function humanScroll(steps = 8, pauseMin = 700, pauseMax = 1400) {
    const docH = () => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
    const realSteps = randInt(Math.max(6, steps - 2), steps + 2);
    const backtrackAt = randInt(2, realSteps - 2);
    const longPauseAt = randInt(2, realSteps - 1);
    let prevH = 0;
    for (let i = 1; i <= realSteps; i++) {
      const target = (docH() / realSteps) * i + rand(-40, 40);
      window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
      await sleep(rand(pauseMin, pauseMax));
      if (i === backtrackAt) {
        // small backtrack
        window.scrollBy({ top: -rand(80, 220), behavior: 'smooth' });
        await sleep(rand(400, 900));
      }
      if (i === longPauseAt) {
        await sleep(rand(2200, 4800)); // "reading" pause
      }
      // mouse-move sim
      try {
        const ev = new MouseEvent('mousemove', {
          bubbles: true,
          clientX: randInt(50, window.innerWidth - 50),
          clientY: randInt(50, window.innerHeight - 50)
        });
        document.dispatchEvent(ev);
      } catch (e) {}
      const h = docH();
      if (h === prevH && i > 3) break;
      prevH = h;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    await sleep(400);
  }

  // ---------------- Floating panel ----------------
  const panel = document.createElement('div');
  panel.id = 'fvr-scraper-panel';
  panel.innerHTML = `
    <div class="fvr-row fvr-header" id="fvr-header">
      <strong id="fvr-title">GigSignal</strong>
      <button id="fvr-close" title="Hide">×</button>
    </div>
    <div class="fvr-tabs" id="fvr-tabs">
      <button class="fvr-tab fvr-tab-active" data-tab="scan" type="button">🔍 Scan</button>
      <button class="fvr-tab" data-tab="trending" type="button">🔥 Trending</button>
      <button class="fvr-tab" data-tab="feedback" type="button">💬 Feedback</button>
    </div>
    <div class="fvr-pane fvr-pane-active" data-pane="scan">
    <div class="fvr-meta" id="fvr-meta">Ready.</div>
    <div class="fvr-row">
      <button id="fvr-scan">Scan now</button>
      <button id="fvr-csv" disabled>Copy CSV</button>
      <button id="fvr-dl" disabled>Download CSV</button>
    </div>
    <hr class="fvr-hr"/>
    <div class="fvr-row"><strong style="font-size:12px">Auto-Queue</strong></div>
    <div class="fvr-meta" id="fvr-q-meta">Idle.</div>
    <div class="fvr-row">
      <label style="font-size:11px;flex:1">Delay sec min/max</label>
      <input id="fvr-dmin" type="number" value="22" min="5" max="120" style="width:48px"/>
      <input id="fvr-dmax" type="number" value="48" min="5" max="180" style="width:48px"/>
    </div>
    <div class="fvr-row">
      <label style="font-size:11px;flex:1">Pages per keyword</label>
      <input id="fvr-pages" type="number" value="1" min="1" max="10" style="width:48px"/>
    </div>
    <div class="fvr-row"><label style="font-size:11px;flex:1">Your keywords (one per line or comma-separated)</label></div>
    <textarea id="fvr-kw-input" placeholder="logo design&#10;wordpress development&#10;or: logo design, seo audit, video editing" style="width:100%;height:80px;background:#050a1f;color:#efe9da;border:1px solid #c9a14a;border-radius:4px;padding:4px;font-size:11px;font-family:monospace"></textarea>
    <div class="fvr-row">
      <button id="fvr-use-kw">Use these keywords</button>
      <button id="fvr-load-kw">Load sample keywords</button>
    </div>
    <div class="fvr-meta" id="fvr-kw-warn" style="display:none;color:#e0b84a"></div>
    <div class="fvr-meta" style="border:0;padding:2px 0;color:#cfc8b8">Tip: if Chrome's "Ask where to save each file before downloading" is ON, you'll get a save dialog per CSV mid-run. Turn it off (Settings → Downloads) for a walk-away run.</div>
    <div class="fvr-row">
      <button id="fvr-start">Start</button>
    </div>
    <div class="fvr-row">
      <button id="fvr-pause">Pause</button>
      <button id="fvr-resume">Resume</button>
      <button id="fvr-stop">Stop</button>
    </div>
    <details class="fvr-preview">
      <summary>Progress</summary>
      <pre id="fvr-prev"></pre>
    </details>
    <hr class="fvr-hr"/>
    <div class="fvr-row"><strong style="font-size:12px">Phase 2 — Detail Scrape</strong></div>
    <div class="fvr-meta" id="fvr-d-meta">Idle.</div>
    <div class="fvr-row">
      <label style="font-size:11px;flex:1">Delay sec min/max</label>
      <input id="fvr-d-dmin" type="number" value="35" min="10" max="180" style="width:48px"/>
      <input id="fvr-d-dmax" type="number" value="75" min="10" max="300" style="width:48px"/>
    </div>
    <div class="fvr-row">
      <button id="fvr-d-load-last">Load URLs from last SERP</button>
    </div>
    <textarea id="fvr-d-urls" placeholder="Paste gig URLs, one per line (or click Load URLs above)" style="width:100%;height:80px;background:#050a1f;color:#efe9da;border:1px solid #c9a14a;border-radius:4px;padding:4px;font-size:11px;font-family:monospace"></textarea>
    <div class="fvr-row">
      <button id="fvr-d-start">Start Detail</button>
      <button id="fvr-d-pause">Pause</button>
      <button id="fvr-d-resume">Resume</button>
      <button id="fvr-d-stop">Stop</button>
    </div>
    </div><!-- /pane scan -->

    <div class="fvr-pane" data-pane="trending">
      <div class="fvr-meta" id="fvr-tr-meta">🔥 Hot freelance keywords right now.</div>
      <div class="fvr-row" style="gap:4px;flex-wrap:nowrap">
        <input id="fvr-tr-seed" type="text" placeholder="seed (e.g. ai, logo, video)" style="flex:1;background:#050a1f;color:#efe9da;border:1px solid #c9a14a;border-radius:4px;padding:5px;font-size:11px"/>
        <button id="fvr-tr-refresh" type="button" style="flex:0;min-width:72px">Refresh</button>
      </div>
      <div id="fvr-tr-chips" class="fvr-chips"></div>
      <div id="fvr-tr-list" class="fvr-tr-list"></div>
    </div>

    <div class="fvr-pane" data-pane="feedback">
      <div class="fvr-meta">💬 Help shape GigSignal — your feedback goes straight to the SkynetLabs team.</div>
      <div class="fvr-row" style="margin-bottom:4px"><label style="font-size:11px;flex:1">How's it working for you?</label></div>
      <div id="fvr-fb-stars" class="fvr-stars" role="radiogroup" aria-label="rating">
        <span data-star="1" role="radio" aria-label="1 star">★</span><span data-star="2" role="radio" aria-label="2 stars">★</span><span data-star="3" role="radio" aria-label="3 stars">★</span><span data-star="4" role="radio" aria-label="4 stars">★</span><span data-star="5" role="radio" aria-label="5 stars">★</span>
      </div>
      <textarea id="fvr-fb-text" placeholder="What works? What's missing? What would make this a must-have?" style="width:100%;height:88px;background:#050a1f;color:#efe9da;border:1px solid #c9a14a;border-radius:4px;padding:6px;font-size:11px;font-family:inherit"></textarea>
      <div class="fvr-row"><button id="fvr-fb-send" type="button">Send feedback</button></div>
      <div class="fvr-meta" id="fvr-fb-status" style="border:0;padding:2px 0"></div>
      <div class="fvr-meta" style="border:0;padding:2px 0;color:#cfc8b8">Or email us directly: <a href="mailto:info@skynetjoe.com" style="color:#c9a14a">info@skynetjoe.com</a></div>
    </div>

    <div class="fvr-footer">
      <span>GigSignal by <b>SkynetLabs</b></span>
      <span>Built &amp; designed by <a href="https://waseemnasir.com" target="_blank" rel="noopener">waseemnasir.com</a> · <a href="https://skynetjoe.com" target="_blank" rel="noopener">skynetjoe.com</a></span>
    </div>
  `;
  document.body.appendChild(panel);

  // Render version from the manifest at runtime — never hardcode (AUDIT #10).
  (function setPanelVersion() {
    let v = '';
    try { v = chrome.runtime.getManifest().version || ''; } catch (e) {}
    const t = document.getElementById('fvr-title');
    if (t) t.textContent = v ? `GigSignal v${v}` : 'GigSignal';
  })();

  // Drag panel by header
  (function makeDraggable() {
    const header = document.getElementById('fvr-header');
    let dragging = false, sx = 0, sy = 0, px = 0, py = 0;
    header.style.cursor = 'move';
    header.addEventListener('mousedown', (e) => {
      if (e.target.id === 'fvr-close') return;
      dragging = true;
      const r = panel.getBoundingClientRect();
      sx = e.clientX; sy = e.clientY; px = r.left; py = r.top;
      panel.style.right = 'auto'; panel.style.bottom = 'auto';
      panel.style.left = px + 'px'; panel.style.top = py + 'px';
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      panel.style.left = (px + e.clientX - sx) + 'px';
      panel.style.top = (py + e.clientY - sy) + 'px';
    });
    document.addEventListener('mouseup', () => { dragging = false; });
  })();

  let lastData = [];
  let lastKeyword = '';

  function setMeta(s) { const el = document.getElementById('fvr-meta'); if (el) el.textContent = s; }
  function setQMeta(s) { const el = document.getElementById('fvr-q-meta'); if (el) el.textContent = s; }
  function setPrev(o) { const el = document.getElementById('fvr-prev'); if (el) el.textContent = typeof o === 'string' ? o : JSON.stringify(o, null, 2); }

  function csvEscape(v) {
    const s = v == null ? '' : String(v).replace(/"/g, '""');
    return /[",\n\r]/.test(s) ? `"${s}"` : s;
  }
  function toCSV(rows) {
    if (!rows.length) return '';
    const cols = Object.keys(rows[0]);
    return [cols.join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))].join('\n');
  }
  async function copy(s) {
    try { await navigator.clipboard.writeText(s); } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = s; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
  }

  // ---------------- Manual buttons ----------------
  document.getElementById('fvr-close').onclick = () => panel.style.display = 'none';

  document.getElementById('fvr-scan').onclick = async () => {
    if (isBlocked()) { setMeta('BLOCKED — ' + blockedReason() + '. Solve, then retry.'); return; }
    setMeta('Scrolling to load all cards...');
    await humanScroll(8, 700, 1400);
    lastKeyword = getKeyword();
    const cards1 = detectCards();
    lastData = scan(lastKeyword, getPage());
    console.log('[FVR] scan1:', { keyword: lastKeyword, cards: cards1.length, rows: lastData.length });
    if (lastData.length === 0) {
      await sleep(rand(1500, 2500));
      const cards2 = detectCards();
      lastData = scan(lastKeyword, getPage());
      console.log('[FVR] scan2:', { keyword: lastKeyword, cards: cards2.length, rows: lastData.length });
    }
    const ok = lastData.length > 0;
    document.getElementById('fvr-csv').disabled = !ok;
    document.getElementById('fvr-dl').disabled = !ok;
    setMeta(`"${lastKeyword}" — ${lastData.length} gigs.`);
    setPrev(lastData.slice(0, 3));
  };

  document.getElementById('fvr-csv').onclick = async () => {
    await copy(toCSV(lastData));
    setMeta(`Copied ${lastData.length} rows.`);
  };

  document.getElementById('fvr-dl').onclick = () => {
    const slug = lastKeyword.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const stamp = new Date().toISOString().slice(0, 10);
    const bom = '﻿';
    const blob = new Blob([bom + toCSV(lastData)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `fiverr-${slug}-${stamp}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMeta('Downloaded.');
  };

  // ---------------- Auto-queue ----------------
  // `loadedKeywords` is the array the run queue consumes — it is sent verbatim as
  // `keywords` in the FVR_START message to background.js. Both the user textarea
  // ("Use these keywords") and the bundled sample list now feed THIS variable.
  let loadedKeywords = [];
  let loadedPagesPerKw = 1;

  const KW_STORAGE_KEY = 'gs_user_keywords';   // persisted user keyword list (AUDIT #1)
  const KW_WARN_THRESHOLD = 25;                // soft guardrail size (AUDIT #17)
  let kwWarnAck = false;                        // user acknowledged the long-list warning

  // Parse a textarea blob: accept one-per-line AND/OR comma-separated. Trim, drop
  // empties, dedupe (case-insensitive) while preserving first-seen order/casing.
  function parseKeywordInput(raw) {
    if (!raw) return [];
    const parts = String(raw).split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const p of parts) {
      const k = p.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(p);
    }
    return out;
  }

  function setKwWarn(msg) {
    const el = document.getElementById('fvr-kw-warn');
    if (!el) return;
    if (msg) { el.textContent = msg; el.style.display = ''; }
    else { el.textContent = ''; el.style.display = 'none'; }
  }

  // Repopulate textarea from storage on panel load (AUDIT #1 — persistence).
  (async function restoreUserKeywords() {
    try {
      const got = await chrome.storage.local.get(KW_STORAGE_KEY);
      const saved = got && got[KW_STORAGE_KEY];
      const ta = document.getElementById('fvr-kw-input');
      if (ta && Array.isArray(saved) && saved.length) {
        ta.value = saved.join('\n');
        setQMeta(`Restored ${saved.length} saved keyword(s). Edit, then "Use these keywords".`);
      }
    } catch (e) {}
  })();

  // "Use these keywords" — load the user's textarea list into the run queue var,
  // persist it, and reset the guardrail acknowledgement (list changed).
  document.getElementById('fvr-use-kw').onclick = async () => {
    const ta = document.getElementById('fvr-kw-input');
    const kws = parseKeywordInput(ta ? ta.value : '');
    if (!kws.length) { setKwWarn(''); setQMeta('No keywords entered. Type some or click "Load sample keywords".'); return; }
    loadedKeywords = kws;
    kwWarnAck = false;
    try { await chrome.storage.local.set({ [KW_STORAGE_KEY]: kws }); } catch (e) {}
    if (kws.length > KW_WARN_THRESHOLD) {
      setKwWarn(`Heads up: ${kws.length} keywords is a long run — it takes longer and increases account / rate-limit risk. Click Start to confirm and proceed.`);
    } else {
      setKwWarn('');
    }
    setQMeta(`Ready: ${kws.length} keyword(s) loaded. Click Start.`);
    setPrev(loadedKeywords);
  };

  // "Load sample keywords" — fill the textarea with the bundled defaults as an
  // editable starting template (bundled list is no longer the only path; AUDIT #1).
  document.getElementById('fvr-load-kw').onclick = async () => {
    try {
      const url = chrome.runtime.getURL('keywords.json');
      const res = await fetch(url);
      const data = await res.json();
      const sample = data.keywords || [];
      const ta = document.getElementById('fvr-kw-input');
      if (ta) ta.value = sample.join('\n');
      const pagesInput = document.getElementById('fvr-pages');
      if (pagesInput && data.pages_per_keyword) { pagesInput.value = String(data.pages_per_keyword); loadedPagesPerKw = data.pages_per_keyword; }
      setKwWarn('');
      setQMeta(`Filled ${sample.length} sample keywords (v${data.version}). Edit them, then click "Use these keywords".`);
      setPrev(sample);
    } catch (e) {
      setQMeta('Failed to load sample keywords.json: ' + e.message);
    }
  };

  document.getElementById('fvr-start').onclick = async () => {
    if (!loadedKeywords.length) { setQMeta('Enter keywords and click "Use these keywords" first.'); return; }
    // Soft guardrail (AUDIT #17): long lists require one acknowledgement.
    if (loadedKeywords.length > KW_WARN_THRESHOLD && !kwWarnAck) {
      const ok = confirm(`You have ${loadedKeywords.length} keywords. Long runs take longer and increase account / rate-limit risk. Start anyway?`);
      if (!ok) { setQMeta('Cancelled. Trim your list or proceed when ready.'); return; }
      kwWarnAck = true;
      setKwWarn('');
    }
    const dmin = parseInt(document.getElementById('fvr-dmin').value, 10) || 22;
    const dmax = parseInt(document.getElementById('fvr-dmax').value, 10) || 48;
    const pages = parseInt(document.getElementById('fvr-pages').value, 10) || loadedPagesPerKw || 1;
    const res = await chrome.runtime.sendMessage({
      type: 'FVR_START',
      keywords: loadedKeywords,
      delayMin: dmin,
      delayMax: dmax,
      pagesPerKw: pages
    });
    setQMeta(`Auto-run started. ${loadedKeywords.length} kw × ${pages} page(s) = ${res?.total || '?'} tasks.`);
  };

  document.getElementById('fvr-pause').onclick = async () => {
    await chrome.runtime.sendMessage({ type: 'FVR_PAUSE' });
    setQMeta('Paused.');
  };
  document.getElementById('fvr-resume').onclick = async () => {
    await chrome.runtime.sendMessage({ type: 'FVR_RESUME' });
    setQMeta('Resumed.');
  };
  document.getElementById('fvr-stop').onclick = async () => {
    await chrome.runtime.sendMessage({ type: 'FVR_STOP' });
    setQMeta('Stopped.');
  };

  // ---------------- Auto-run handler on page load ----------------
  async function autoRun() {
    let state;
    try {
      state = await chrome.runtime.sendMessage({ type: 'FVR_GET_STATE' });
    } catch (e) {
      setQMeta('SW message failed: ' + e.message);
      return;
    }
    if (!state || !state.active || state.paused) {
      if (state) setQMeta(`Idle. Done: ${state.done?.length || 0}, Failed: ${state.failed?.length || 0}, Queue: ${state.queue?.length || 0}.`);
      return;
    }
    const expected = state.current && state.current.keyword;
    const expectedPage = state.current && state.current.page;
    const here = getKeyword();
    const herePage = getPage();
    if (!expected || expected !== here || expectedPage !== herePage) {
      setQMeta(`Wrong page. Expected "${expected}" p${expectedPage}, got "${here}" p${herePage}. Skipping.`);
      return;
    }

    // Wait for SPA hydration (2s) then check block status
    await sleep(rand(1800, 2600));
    if (isBlocked()) {
      const reason = blockedReason();
      setQMeta(`BLOCKED on "${expected}" p${expectedPage} (${reason}). Solve → Resume.`);
      await chrome.runtime.sendMessage({ type: 'FVR_BLOCKED', reason });
      return;
    }

    setQMeta(`AUTO: scrolling "${expected}" p${expectedPage}...`);
    await humanScroll(state.scrollSteps || 8, state.scrollPauseMin || 700, state.scrollPauseMax || 1400);
    let rows = scan(expected, expectedPage);
    if (rows.length === 0) {
      // retry once after extra settle
      setQMeta(`AUTO: 0 rows on "${expected}" p${expectedPage}, retrying after settle...`);
      await sleep(rand(2500, 4500));
      await humanScroll(4, 600, 1100);
      rows = scan(expected, expectedPage);
    }
    setQMeta(`AUTO: "${expected}" p${expectedPage} → ${rows.length} gigs. Saving...`);
    await chrome.runtime.sendMessage({ type: 'FVR_PAGE_RESULT', keyword: expected, page: expectedPage, rows });
    const post = await chrome.runtime.sendMessage({ type: 'FVR_GET_STATE' });
    setQMeta(`Done "${expected}" p${expectedPage}. Queue: ${post.queue.length}. Next in ${post.delayMin}-${post.delayMax}s.`);
    setPrev({ done: post.done.length, failed: post.failed.length, queue_left: post.queue.length, next: post.queue[0], total_rows: post.allRows.length });
  }

  // Storage-driven status refresh (event-driven, not polling)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.fvr_state) return;
    const s = changes.fvr_state.newValue;
    if (s && s.active) {
      const cur = s.current ? `${s.current.keyword} p${s.current.page}` : '(waiting)';
      const q = s.queue?.length || 0;
      const d = s.done?.length || 0;
      const f = s.failed?.length || 0;
      const r = s.allRows?.length || 0;
      setQMeta(`RUNNING — ${cur} — done:${d} failed:${f} queue:${q} rows:${r}`);
    }
  });

  // Listen for completion
  function oppEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  // In-extension ranked opportunity report — renders the scored top keywords
  // straight into the panel so the user never has to open a spreadsheet.
  let lastOpps = [];
  function renderOpps(opps) {
    const host = document.getElementById('fvr-q-meta');
    if (!host || !host.parentNode) return;
    lastOpps = opps || [];
    let box = document.getElementById('fvr-opps');
    if (!box) {
      box = document.createElement('div');
      box.id = 'fvr-opps';
      box.style.cssText = 'margin-top:8px;max-height:320px;overflow:auto;border-top:1px solid rgba(201,161,74,0.4);padding-top:6px;';
      host.parentNode.insertBefore(box, host.nextSibling);
    }
    if (!opps || !opps.length) { box.innerHTML = '<div style="font-size:11px;opacity:.7">No ranked opportunities (run produced no keyword summary).</div>'; return; }
    const colors = { 'Strong opening': '#3fa34d', 'Worth a look': '#c9a14a', 'Contested': '#d9822b', 'Saturated': '#8a8a8a' };
    const rows = opps.map((o, i) => {
      const c = colors[o.opportunity_label] || '#c9a14a';
      const price = o.median_price_usd ? '$' + o.median_price_usd : '—';
      const mkt = o.est_market_usd ? '~$' + Number(o.est_market_usd).toLocaleString() + ' mkt*' : '';
      const vel = o.velocity ? ' · <span style="color:#3fa34d;">' + oppEsc(o.velocity) + '</span>' : '';
      const verdict = o.verdict ? '<br><span style="font-style:italic;">' + oppEsc(o.verdict) + '</span>' : '';
      const beat = o.beatable_pct != null ? o.beatable_pct + '% beatable · ' : '';
      const demand = o.demand_label ? oppEsc(o.demand_label) + (mkt ? ' · ' + mkt : '') : mkt;
      return '<div style="display:grid;grid-template-columns:16px 32px 1fr;gap:6px;align-items:start;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);font-size:11px;line-height:1.4;">'
        + '<span style="opacity:.55;">' + (i + 1) + '</span>'
        + '<span style="background:' + c + ';color:#0e1a3a;font-weight:700;text-align:center;border-radius:3px;padding:2px 0;height:fit-content;">' + o.opportunity_score + '</span>'
        + '<span><b>' + oppEsc(o.keyword) + '</b> <span style="color:' + c + ';">· ' + oppEsc(o.opportunity_label) + '</span>' + vel
        + verdict
        + '<br><span style="opacity:.65;">' + (o.gig_count || 0) + ' gigs · ' + beat + 'median ' + price + '</span>'
        + (demand ? '<br><span style="opacity:.65;">' + demand + '</span>' : '')
        + '</span>'
        + '</div>';
    }).join('');
    box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">'
      + '<span style="font-size:11px;font-weight:700;color:#c9a14a;letter-spacing:.04em;">TOP OPPORTUNITIES — best first</span>'
      + '<button id="fvr-opps-export" type="button" style="flex:0;min-width:0;padding:3px 8px;font-size:10px;">⬇ CSV</button>'
      + '</div>' + rows
      + '<div style="font-size:9px;opacity:.5;margin-top:4px;">*market = total reviews × median price — rough lifetime proxy, not monthly revenue.</div>';
    const exp = document.getElementById('fvr-opps-export');
    if (exp) exp.addEventListener('click', exportOpps);
  }

  // One-click export of the ranked opportunity report (BOM + CSV blob download).
  function exportOpps() {
    if (!lastOpps.length) return;
    const slug = (lastKeyword || 'report').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
    const stamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob(['﻿' + toCSV(lastOpps)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `gigsignal-opportunities-${slug || 'report'}-${stamp}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'FVR_DONE') {
      setQMeta(`✓ ALL DONE. Done: ${msg.summary.done.length}. Failed: ${msg.summary.failed.length}. Rows: ${msg.summary.total_rows}.`);
      setPrev(msg.summary);
      renderOpps(msg.opportunities || []);
    }
  });

  // ---------------- Detail Scrape UI ----------------
  function setDMeta(s) { const el = document.getElementById('fvr-d-meta'); if (el) el.textContent = s; }

  document.getElementById('fvr-d-load-last').onclick = async () => {
    const state = await chrome.runtime.sendMessage({ type: 'FVR_GET_STATE' });
    const urls = (state.allRows || []).map((r) => r.gig_url).filter(Boolean);
    const unique = Array.from(new Set(urls));
    document.getElementById('fvr-d-urls').value = unique.join('\n');
    setDMeta(`Loaded ${unique.length} unique gig URLs from last SERP run.`);
  };

  document.getElementById('fvr-d-start').onclick = async () => {
    const raw = document.getElementById('fvr-d-urls').value;
    const urls = raw.split('\n').map((s) => s.trim()).filter((s) => s.startsWith('http'));
    if (urls.length === 0) { setDMeta('No URLs. Paste or load first.'); return; }
    const dmin = parseInt(document.getElementById('fvr-d-dmin').value, 10) || 35;
    const dmax = parseInt(document.getElementById('fvr-d-dmax').value, 10) || 75;
    const eta = Math.round(urls.length * ((dmin + dmax) / 2 + 8) / 60);
    if (!confirm(`Deep-scrape ${urls.length} gigs. ETA ~${eta} min. Continue?`)) return;
    const res = await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_START', urls, delayMin: dmin, delayMax: dmax });
    setDMeta(`Detail run started. ${urls.length} URLs queued.`);
  };
  document.getElementById('fvr-d-pause').onclick = async () => { await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_PAUSE' }); setDMeta('Paused.'); };
  document.getElementById('fvr-d-resume').onclick = async () => { await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_RESUME' }); setDMeta('Resumed.'); };
  document.getElementById('fvr-d-stop').onclick = async () => { await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_STOP' }); setDMeta('Stopped (CSV saved).'); };

  // Storage-driven detail status
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.fvr_state) return;
    const s = changes.fvr_state.newValue;
    if (s && s.detailActive) {
      const cur = s.detailCurrent ? s.detailCurrent.url.slice(-60) : '(waiting)';
      const q = s.detailQueue?.length || 0;
      const d = s.detailDone?.length || 0;
      const f = s.detailFailed?.length || 0;
      const r = s.detailRows?.length || 0;
      setDMeta(`DETAIL — ...${cur} — done:${d} failed:${f} queue:${q} rows:${r}`);
    }
  });

  // ---------------- Tabs ----------------
  (function initTabs() {
    const tabs = panel.querySelectorAll('.fvr-tab');
    const panes = panel.querySelectorAll('.fvr-pane');
    let trendingLoaded = false;
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const name = tab.getAttribute('data-tab');
        tabs.forEach((t) => t.classList.toggle('fvr-tab-active', t === tab));
        panes.forEach((p) => p.classList.toggle('fvr-pane-active', p.getAttribute('data-pane') === name));
        if (name === 'trending' && !trendingLoaded) { trendingLoaded = true; loadTrending(); }
      });
    });
  })();

  // ---------------- Trending tab ----------------
  // Data comes from the SW (FVR_TRENDING): bundled trending.json merged with live
  // Google Autocomplete + 📈Rising/🆕New diff. Each item ＋-adds into the scan list.
  let trCurrentCat = 'All';
  let trItems = [];
  function setTrMeta(s) { const el = document.getElementById('fvr-tr-meta'); if (el) el.textContent = s; }

  async function loadTrending(seed) {
    setTrMeta('Loading trending keywords…');
    try {
      const res = await chrome.runtime.sendMessage({ type: 'FVR_TRENDING', seed: seed || '' });
      trItems = (res && res.items) || [];
      renderTrendingChips();
      renderTrending();
      const live = res && res.live_count ? ` · ${res.live_count} live` : '';
      setTrMeta(`${trItems.length} trending keywords${live}. Tap ＋ to add to your scan list.`);
    } catch (e) {
      setTrMeta('Could not load trending: ' + (e && e.message));
    }
  }

  function renderTrendingChips() {
    const host = document.getElementById('fvr-tr-chips');
    if (!host) return;
    const cats = ['All', ...Array.from(new Set(trItems.map((i) => i.category))).filter(Boolean)];
    host.innerHTML = cats.map((c) =>
      `<button class="fvr-chip${c === trCurrentCat ? ' fvr-chip-active' : ''}" data-cat="${oppEsc(c)}" type="button">${oppEsc(c)}</button>`
    ).join('');
    host.querySelectorAll('.fvr-chip').forEach((ch) => {
      ch.addEventListener('click', () => { trCurrentCat = ch.getAttribute('data-cat'); renderTrendingChips(); renderTrending(); });
    });
  }

  function renderTrending() {
    const host = document.getElementById('fvr-tr-list');
    if (!host) return;
    const items = trCurrentCat === 'All' ? trItems : trItems.filter((i) => i.category === trCurrentCat);
    if (!items.length) { host.innerHTML = '<div style="font-size:11px;opacity:.7;padding:6px 0">No trending keywords. Try Refresh with a seed (e.g. "ai").</div>'; return; }
    host.innerHTML = items.map((it) => {
      const badge = it.badge && it.badge !== 'Live' ? `<span class="fvr-tr-badge">${oppEsc(it.badge)}</span>` : '';
      return `<div class="fvr-tr-item">`
        + `<button class="fvr-tr-add" data-kw="${oppEsc(it.keyword)}" title="Add to scan list" type="button">＋</button>`
        + `<span class="fvr-tr-kw">${oppEsc(it.keyword)}</span>`
        + badge
        + `<span class="fvr-tr-cat">${oppEsc(it.category)}</span>`
        + `</div>`;
    }).join('');
    host.querySelectorAll('.fvr-tr-add').forEach((b) => {
      b.addEventListener('click', () => addKeywordToScan(b.getAttribute('data-kw'), b));
    });
  }

  // Append a trending keyword into the Scan textarea (dedup), then nudge to Scan.
  function addKeywordToScan(kw, btn) {
    const ta = document.getElementById('fvr-kw-input');
    if (!ta) return;
    const existing = parseKeywordInput(ta.value);
    if (!existing.some((k) => k.toLowerCase() === kw.toLowerCase())) {
      existing.push(kw);
      ta.value = existing.join('\n');
    }
    if (btn) { btn.textContent = '✓'; btn.disabled = true; }
    setQMeta(`Added "${kw}". ${existing.length} keyword(s) staged — open Scan, then "Use these keywords".`);
  }

  (function initTrendingControls() {
    const refresh = document.getElementById('fvr-tr-refresh');
    const seed = document.getElementById('fvr-tr-seed');
    if (refresh) refresh.addEventListener('click', () => loadTrending(seed ? seed.value.trim() : ''));
    if (seed) seed.addEventListener('keydown', (e) => { if (e.key === 'Enter') loadTrending(seed.value.trim()); });
  })();

  // ---------------- Feedback tab ----------------
  let fbRating = 0;
  (function initFeedback() {
    const stars = panel.querySelectorAll('#fvr-fb-stars span');
    stars.forEach((star) => {
      star.addEventListener('click', () => {
        fbRating = parseInt(star.getAttribute('data-star'), 10) || 0;
        stars.forEach((s) => s.classList.toggle('fvr-star-on', (parseInt(s.getAttribute('data-star'), 10) || 0) <= fbRating));
      });
    });
    const send = document.getElementById('fvr-fb-send');
    if (send) send.addEventListener('click', () => {
      const text = (document.getElementById('fvr-fb-text') || {}).value || '';
      const status = document.getElementById('fvr-fb-status');
      if (!fbRating && !text.trim()) { if (status) status.textContent = 'Add a rating or a note first.'; return; }
      let v = ''; try { v = chrome.runtime.getManifest().version || ''; } catch (e) {}
      const subject = `GigSignal feedback${fbRating ? ' — ' + fbRating + '★' : ''}`;
      const body = `Rating: ${fbRating ? fbRating + '/5' : '(none)'}\n\n${text.trim()}\n\n— sent from GigSignal v${v}`;
      window.open(buildMailtoLocal('info@skynetjoe.com', subject, body), '_blank');
      if (status) status.textContent = 'Opening your email app… thank you! 🙏';
    });
  })();

  // Tiny mailto builder — lib.js (with buildMailto) loads only in the SW, so the
  // content script mirrors the same pure one-liner here.
  function buildMailtoLocal(to, subject, body) {
    return `mailto:${to}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;
  }

  // Kick off auto-run after extra hydration delay (was 600ms, bump to 2000ms)
  setTimeout(autoRun, 2000);
})();
