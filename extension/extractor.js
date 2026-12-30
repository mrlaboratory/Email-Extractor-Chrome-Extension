// Runs inside the page (isolated world). Injected by the popup; safe to inject repeatedly.
(() => {
  if (window.__emailExtractor) return;

  // ---------- Page -> text ----------
  // Block boundaries become "\n", inline element boundaries SOFT, <wbr> JOIN, so that
  // "a@gmail.com" next to a "Reply" button never merges, but a split email still does.
  const SOFT = "\u0001";
  const JOIN = "\u0002";
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "HEAD"]);
  const INLINE = new Set(["SPAN", "A", "B", "I", "EM", "STRONG", "MARK", "FONT", "U", "SMALL", "CODE", "S", "SUB", "SUP", "LABEL", "ABBR", "BDI", "BDO"]);

  function decodeCloudflare(hex) {
    const key = parseInt(hex.slice(0, 2), 16);
    let out = "";
    for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
    return out;
  }

  function collectText(root, out) {
    // Explicit stack: deeply nested pages must not overflow the call stack.
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (typeof node === "string") { out.push(node); continue; }
      if (node.nodeType === Node.TEXT_NODE) { out.push(node.data); continue; }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = node.tagName.toUpperCase();
        if (SKIP.has(tag)) continue;
        if (tag === "WBR") { out.push(JOIN); continue; }
        if (tag === "TEXTAREA") { out.push("\n", node.value, "\n"); continue; }
        if (tag === "IFRAME" || tag === "FRAME") {
          let doc = null;
          try { doc = node.contentDocument; } catch { /* cross-origin */ }
          if (doc && doc.documentElement) stack.push("\n", doc.documentElement, "\n");
          continue;
        }
        const href = tag === "A" && node.getAttribute("href");
        if (href && /^\s*mailto:/i.test(href)) {
          let to = href.replace(/^\s*mailto:/i, "").split("?")[0];
          try { to = decodeURIComponent(to); } catch { /* keep raw */ }
          out.push("\n", to, "\n");
        }
        const cf = node.getAttribute("data-cfemail");
        if (cf) { out.push("\n", decodeCloudflare(cf), "\n"); continue; }

        const inline = INLINE.has(tag) && getComputedStyle(node).display === "inline";
        const edge = inline ? SOFT : "\n";
        out.push(edge);
        stack.push(edge);
        if (node.shadowRoot) stack.push(node.shadowRoot);
      }
      for (let c = node.lastChild; c; c = c.previousSibling) stack.push(c);
    }
  }

  // ---------- Text -> emails ----------
  const EMAIL = /(?<![a-z0-9._%+'-])[a-z0-9._%+'-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}/gi;
  const SPACED = /(?<![a-z0-9._%+-])([a-z0-9._%+-]{6,64})[ \t]?@[ \t]?(gmail|yahoo|hotmail|outlook|icloud)[ \t]?\.[ \t]?com(?![a-z0-9])/gi;
  const NOT_TLD = /\.(png|jpe?g|gif|webp|svg|avif|ico|bmp|css|js|mjs|json|html?|php|woff2?|ttf|mp4|webm|pdf)$/;

  function clean(raw) {
    let [local, domain] = raw.toLowerCase().split("@");
    local = local.replace(/^[^a-z0-9]+|\.+$/g, "").replace(/\.{2,}/g, ".");
    // "john@gmail.comReply" / "john@gmail.com.thanks" -> john@gmail.com
    domain = domain.replace(/^(gmail|googlemail|icloud)\.com.*$/, "$1.com");
    const email = `${local}@${domain}`;
    return local && !NOT_TLD.test(email) ? email : null;
  }

  function parse(text, add) {
    text = text
      .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, "")
      .replace(/\u00a0/g, " ")
      .replace(/\uff20/g, "@")
      .replace(/[\u0001\u0002]*\u0002[\u0001\u0002]*/g, "")
      .replace(/[ \t]*[[({][ \t]*at[ \t]*[\])}][ \t]*/gi, "@")
      .replace(/[ \t]*[[({][ \t]*dot[ \t]*[\])}][ \t]*/gi, ".");
    const take = (m) => {
      const email = clean(m);
      if (email) add(email);
      return "\n";
    };
    // Whole emails first; then join inline pieces to catch emails split by markup.
    text = text.replace(EMAIL, take).replace(/\u0001+/g, "").replace(EMAIL, take);
    text.replace(SPACED, (_, l, d) => take(`${l}@${d}.com`));
  }

  // ---------- State ----------
  const found = new Set();
  let generation = 1; // changes whenever the list restarts, so the popup knows to redraw
  let pageUrl = location.href.split("#")[0];
  let running = false;
  let stopRequested = false;

  function reset() {
    found.clear();
    generation++;
  }

  function scan() {
    const url = location.href.split("#")[0];
    if (url !== pageUrl) {
      pageUrl = url;
      if (!running) reset();
    }
    const out = [];
    collectText(document.documentElement, out);
    parse(out.join(""), (e) => found.add(e));
  }

  // ---------- Auto load: scroll + open more comments/replies ----------
  const MORE = [
    /^(view|see|show|load)\s+(\d[\d,.]*\s+|all\s+)*(more|previous|other|older)?\s*(\d[\d,.]*\s+)?(more\s+)?(comments?|repl(y|ies)|answers?)$/i,
    /^(load|show|view)\s+more(\s+results)?$/i,
    /^view hidden comments$/i,
    /replied\s*·\s*\d[\d,.]*\s+repl(y|ies)$/i,
    /^আরও.*(মন্তব্য|কমেন্ট|উত্তর|রিপ্লাই).*(দেখুন|দেখান)$/,
    /^(সব|সবগুলি|[০-৯\d]+টি).*(মন্তব্য|কমেন্ট|উত্তর|রিপ্লাই).*(দেখুন|দেখান)$/,
  ];
  const EXPAND_TEXT = /^(see more|আরও দেখুন)$/i;
  const ONCE = /^view hidden comments$/i;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function findScroller() {
    let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 40 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) return el;
    }
    return document.scrollingElement || document.documentElement;
  }

  function clickMore(scroller, clickedOnce) {
    const dialog = scroller.closest('[role="dialog"]');
    // On a Facebook feed these buttons open a post instead of loading in place.
    const isFeed = /(^|\.)facebook\.com$/.test(location.hostname) && !dialog &&
      !/\/(posts|permalink|videos|reel|photo|watch|share)|story_fbid|fbid=/.test(location.pathname + location.search);
    if (isFeed) return;
    let clicks = 0;
    for (const el of (dialog || document).querySelectorAll('button, [role="button"]')) {
      if (clicks >= 15) break;
      if (el.disabled || el.getAttribute("aria-disabled") === "true" || el.closest("a[href]")) continue;
      const label = el.textContent.trim().replace(/\s+/g, " ");
      if (!label || label.length > 80) continue;
      const expand = EXPAND_TEXT.test(label) && el.closest('[role="article"]');
      if (!expand && !MORE.some((re) => re.test(label))) continue;
      if (!el.getClientRects().length) continue;
      if (ONCE.test(label) || expand) {
        if (clickedOnce.has(el)) continue;
        clickedOnce.add(el);
      }
      el.click();
      clicks++;
    }
  }

  async function loadAll() {
    if (running) return;
    running = true;
    stopRequested = false;
    const clickedOnce = new WeakSet();
    let idle = 0;
    let last = "";
    try {
      // Finishes after ~7 s in which nothing new appears.
      while (!stopRequested && idle < 6) {
        const scroller = findScroller();
        clickMore(scroller, clickedOnce);
        // Nudge up first so "reached the bottom" observers fire again.
        scroller.scrollTop = Math.max(0, scroller.scrollTop - 200);
        await sleep(100);
        scroller.scrollTop = scroller.scrollHeight;
        await sleep(1100);
        scan();
        const now = `${found.size}|${scroller.scrollHeight}`;
        idle = now === last ? idle + 1 : 0;
        last = now;
      }
    } finally {
      running = false;
    }
  }

  window.__emailExtractor = {
    scan,
    rescan() { reset(); scan(); },
    start() { loadAll(); },
    stop() { stopRequested = true; },
    // Only the emails the popup does not have yet, so long lists stay fast.
    state(gen, from) {
      const all = [...found];
      return { generation, running, total: all.length, emails: gen === generation ? all.slice(from) : all };
    },
  };
})();
