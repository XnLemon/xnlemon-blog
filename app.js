/* ==========================================================================
   XnLemon Blog — Flat Editorial Interactive Controller
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.BLOG_DATA;
  const TOKEN_KEY = "xnlemon_owner_token_v1";
  const MEDIA_ORIGIN = "https://xnlemon.top";
  const API_BASE = `${MEDIA_ORIGIN}/api`;
  const STATUS_API = `${API_BASE}/status`;
  const FRAGS_API = `${API_BASE}/fragments`;
  const SPARKS_API = `${API_BASE}/sparks`;
  const MUSIC_API = `${API_BASE}/music`;
  const AUTH_API = `${API_BASE}/auth/verify`;
  const LOGIN_API = `${API_BASE}/auth/login`;
  const LOGOUT_API = `${API_BASE}/auth/logout`;

  let currentCategory = "全部";
  let currentEssayId = null;
  let lampEnabled = true;
  let isOwner = false;
  let selectedFragTag = "此刻";
  let cloudFragments = [...(DATA.fragments || [])];
  let sparkCount = 0;

  function getSavedToken() {
    try {
      return (localStorage.getItem(TOKEN_KEY) || "").trim();
    } catch (_) {
      return "";
    }
  }

  function setSavedToken(tok) {
    try {
      if (tok) localStorage.setItem(TOKEN_KEY, tok);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (_) {}
  }

  function updateOwnerUI() {
    const btn = document.getElementById("open-composer-btn");
    const box = document.getElementById("composer-box");
    if (btn) btn.hidden = !isOwner;
    if (!isOwner && box) box.hidden = true;
    renderFragments();
  }

  async function verifyOwnerToken(token) {
    if (!token) return false;
    try {
      const res = await fetch(AUTH_API, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  }

  async function loginWithPassword(password) {
    try {
      const res = await fetch(LOGIN_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        cache: "no-store"
      });
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, ...body };
    } catch (_) {
      return { ok: false, status: 0, error: "network_error" };
    }
  }

  async function logoutOwner() {
    const token = getSavedToken();
    isOwner = false;
    setSavedToken("");
    updateOwnerUI();
    if (!token) return;
    try {
      await fetch(LOGOUT_API, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch (_) {}
  }

  function formatWait(sec) {
    const s = Math.max(1, Math.ceil(Number(sec) || 60));
    if (s < 60) return `${s} 秒`;
    return `${Math.ceil(s / 60)} 分钟`;
  }

  async function fetchCloudFragments() {
    try {
      const res = await fetch(FRAGS_API, { cache: "no-store" });
      if (!res.ok) return;
      const body = await res.json();
      if (Array.isArray(body.fragments)) {
        cloudFragments = body.fragments;
        renderFragments();
      }
    } catch (_) {}
  }

  async function publishCloudFragment(text, tag) {
    const token = getSavedToken();
    if (!token) return false;
    const res = await fetch(FRAGS_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ text, tag })
    });
    if (res.status === 401) {
      isOwner = false;
      setSavedToken("");
      updateOwnerUI();
      return false;
    }
    if (res.ok) {
      await fetchCloudFragments();
      return true;
    }
    return false;
  }

  async function deleteCloudFragment(id) {
    const token = getSavedToken();
    if (!token) return;
    const res = await fetch(`${FRAGS_API}/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 401) {
      isOwner = false;
      setSavedToken("");
      updateOwnerUI();
      return;
    }
    if (res.ok) {
      await fetchCloudFragments();
    }
  }

  async function fetchSparks() {
    try {
      const res = await fetch(SPARKS_API, { cache: "no-store" });
      if (!res.ok) return;
      const body = await res.json();
      if (typeof body.count === "number") {
        sparkCount = body.count;
        updateSparkUI();
      }
    } catch (_) {}
  }

  async function addSpark() {
    sparkCount += 1;
    updateSparkUI();
    try {
      const res = await fetch(SPARKS_API, { method: "POST" });
      if (res.ok) {
        const body = await res.json();
        if (typeof body.count === "number") {
          sparkCount = body.count;
          updateSparkUI();
        }
      }
    } catch (_) {}
  }

  function updateSparkUI() {
    document.querySelectorAll("[data-spark-count]").forEach((el) => {
      el.textContent = String(sparkCount);
    });
  }

  function playSignature() {
    const svg = document.getElementById("mini-sig");
    if (!svg) return;
    svg.classList.remove("sig-playing");
    void svg.getBoundingClientRect();
    svg.classList.add("sig-playing");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ------------------------------------------------------------------------
     Renderers (Flat Lists — Zero Cards)
     ------------------------------------------------------------------------ */
  function renderFragments() {
    const listEl = document.getElementById("fragments-list");
    const list = cloudFragments.slice(0, 8);
    if (!list.length) {
      listEl.innerHTML = `
        <div class="exhibit-empty">
          <span class="exhibit-tag">EMPTY</span>
          <p class="exhibit-empty-text">暂无碎片 — 留给以后随手记下的一句话。</p>
        </div>
      `;
      return;
    }
    listEl.innerHTML = list
      .map(
        (f) => `
        <article class="fragment-row" ${f.essayId ? `data-open-essay="${escapeHtml(f.essayId)}" style="cursor:pointer"` : ""}>
          <div class="fragment-meta">
            <span>${escapeHtml(f.date)}</span>
            <span class="fragment-tag"><span class="fragment-dot"></span>${escapeHtml(f.tag)}</span>
          </div>
          <div class="fragment-body-wrap">
            <p class="fragment-text">${escapeHtml(f.text)}</p>
            ${isOwner ? `<button class="fragment-del" type="button" data-del-frag="${escapeHtml(f.id)}" title="删除这条碎片">×</button>` : ""}
          </div>
        </article>
      `
      )
      .join("");
  }

  function renderEssayFilters() {
    const preferred = ["Agent", "Tech", "随笔", "Daily", "面经"];
    const tagSet = new Set();
    DATA.essays.forEach((e) => (e.tags || [e.category]).forEach((t) => tagSet.add(t)));
    const ordered = preferred.filter((t) => tagSet.has(t));
    tagSet.forEach((t) => {
      if (!ordered.includes(t)) ordered.push(t);
    });
    const cats = ["全部", ...ordered];

    const row = document.getElementById("essay-filters");
    const scrollLeft = row.scrollLeft;
    row.innerHTML = cats
      .map(
        (c) => `
        <button class="filter-tab ${c === currentCategory ? "is-active" : ""}" data-category="${escapeHtml(c)}">${escapeHtml(c)}</button>
      `
      )
      .join("");
    row.scrollLeft = scrollLeft;
  }

  const FEATURE_SIZES = {
    "assets/uploads/to-my-2026/thanks-2026-cover.png": [1600, 900],
    "assets/uploads/powercontext-openclaw/cover.png": [1600, 900],
    "assets/uploads/2026/08/HPP3CX6bEAAk-fM--1-.jpg": [1530, 1979],
    "assets/uploads/2026/08/HOoHboXbgAAj3L5.jpg": [1582, 2048],
    "assets/uploads/2026/07/977C3A8A95B2CC8FDAA7881E82F8138F.jpg": [2000, 2829],
    "assets/uploads/2026/07/96138542c945b9121b8cb1a692d5a6cc.jpg": [1600, 1171],
    "assets/uploads/2026/07/2078F2692825439EDC8EA55E82B04C69.jpg": [1920, 1097],
    "assets/uploads/2026/03/FBA09E161DEDACD54B838C149FAAD534-3.jpg": [1920, 1023]
  };

  function thumbUrl(src) {
    if (!src) return "";
    if (src.startsWith("assets/")) {
      const basename = src.split("/").pop().replace(/\.[^.]+$/, "");
      return `assets/thumbs/${basename}.jpg`;
    }
    if (src.includes("images.unsplash.com")) {
      const url = new URL(src);
      url.searchParams.set("w", "360");
      url.searchParams.set("q", "70");
      return url.href;
    }
    return src;
  }

  const readerAssetLoads = new Map();
  function loadReaderAssets() {
    const appScript = document.getElementById("blog-app");
    return Promise.all([
      ["link", appScript.dataset.figuresCss],
      ["script", appScript.dataset.widgetsSrc]
    ].map(([tag, url]) => {
      if (!readerAssetLoads.has(url)) {
        readerAssetLoads.set(url, new Promise((resolve, reject) => {
          const el = document.createElement(tag);
          if (tag === "link") {
            el.rel = "stylesheet";
            el.href = url;
          } else {
            el.src = url;
            el.defer = true;
          }
          el.onload = resolve;
          el.onerror = () => {
            el.remove();
            readerAssetLoads.delete(url);
            reject(new Error(`Could not load ${url}`));
          };
          document.head.appendChild(el);
        }));
      }
      return readerAssetLoads.get(url);
    }));
  }

  function prepareBodyImages(body) {
    body.querySelectorAll("img").forEach((img) => {
      img.loading = "lazy";
      img.decoding = "async";
    });
  }

  function renderBodyHtml(body, html) {
    // Set loading hints before attaching images, so eager requests never start.
    const template = document.createElement("template");
    template.innerHTML = html;
    prepareBodyImages(template.content);
    template.content.querySelectorAll("table").forEach((table) => {
      if (table.parentElement?.classList.contains("table-scroll")) return;
      const wrapper = document.createElement("div");
      wrapper.className = "table-scroll";
      wrapper.tabIndex = 0;
      wrapper.setAttribute("role", "region");
      wrapper.setAttribute("aria-label", "表格，可横向滚动");
      table.replaceWith(wrapper);
      wrapper.appendChild(table);
    });
    body.replaceChildren(template.content);
  }

  function renderEssays() {
    const listEl = document.getElementById("essay-list");
    const filtered =
      currentCategory === "全部"
        ? DATA.essays
        : DATA.essays.filter((e) => (e.tags || [e.category]).includes(currentCategory));

    listEl.innerHTML = filtered
      .map((e) => {
        const hasThumb = Boolean(e.featureImage);
        const thumbHtml = hasThumb
          ? `<div class="essay-thumb"><img src="${escapeHtml(thumbUrl(e.featureImage))}" alt="${escapeHtml(e.title)}" loading="lazy" decoding="async" width="148" height="92"></div>`
          : "";
        return `
        <article class="essay-row ${hasThumb ? "has-thumb" : ""}" data-open-essay="${escapeHtml(e.id)}" tabindex="0" role="button">
          <div class="essay-aside">
            <div class="essay-date">${escapeHtml(e.date)}</div>
            <div class="essay-meta">${escapeHtml((e.tags || [e.category]).join(" / "))}</div>
            <div class="essay-meta">${escapeHtml(e.readTime)}</div>
          </div>
          <div>
            <h3 class="essay-title">${escapeHtml(e.title)}</h3>
            ${e.excerpt ? `<p class="essay-excerpt">${escapeHtml(e.excerpt)}</p>` : ""}
          </div>
          ${thumbHtml}
        </article>
      `;
      })
      .join("");
  }

  const GISCUS_CONFIG = {
    repo: "XnLemon/xnlemon-blog",
    repoId: "R_kgDOWRFRIw",
    category: "Announcements",
    categoryId: "DIC_kwDOWRFRI84DNXa_",
    theme: "https://xnlemon.top/styles/giscus.css?v=1",
    lang: "zh-CN"
  };

  let currentGiscusTerm = "";

  function mountComments(term) {
    const section = document.getElementById("article-comments");
    const mount = document.getElementById("giscus-mount");
    if (!section || !mount) return;
    section.hidden = false;
    if (currentGiscusTerm === term && mount.querySelector("iframe.giscus-frame")) {
      return;
    }
    currentGiscusTerm = term;

    const iframe = mount.querySelector("iframe.giscus-frame");
    if (iframe && iframe.contentWindow) {
      iframe.contentWindow.postMessage(
        { giscus: { setConfig: { term } } },
        "https://giscus.app"
      );
      return;
    }

    mount.innerHTML = "";
    const script = document.createElement("script");
    script.src = "https://giscus.app/client.js";
    script.async = true;
    script.crossOrigin = "anonymous";
    script.dataset.repo = GISCUS_CONFIG.repo;
    script.dataset.repoId = GISCUS_CONFIG.repoId;
    script.dataset.category = GISCUS_CONFIG.category;
    script.dataset.categoryId = GISCUS_CONFIG.categoryId;
    script.dataset.mapping = "specific";
    script.dataset.term = term;
    script.dataset.strict = "1";
    script.dataset.reactionsEnabled = "1";
    script.dataset.emitMetadata = "0";
    script.dataset.inputPosition = "top";
    script.dataset.theme = GISCUS_CONFIG.theme;
    script.dataset.lang = GISCUS_CONFIG.lang;
    script.dataset.loading = "lazy";
    mount.appendChild(script);
  }

  function hideComments() {
    const section = document.getElementById("article-comments");
    if (section) section.hidden = true;
  }

  function triggerReaderReveal() {
    const reader = document.getElementById("reader-view");
    if (!reader) return;
    reader.classList.remove("is-revealing");
    void reader.offsetWidth;
    reader.classList.add("is-revealing");
  }

  /* ------------------------------------------------------------------------
     Article & About Reader Navigation (with #post/<slug> & #about routing)
     ------------------------------------------------------------------------ */
  function openEssay(essayId, pushHash = true) {
    const essay = DATA.essays.find((e) => e.id === essayId);
    if (!essay) return;

    currentEssayId = essayId;
    document.title = `${essay.title} · XnLemon's Blog`;
    if (pushHash && location.hash !== `#post/${essayId}`) {
      history.pushState(null, "", `#post/${essayId}`);
    }

    document.getElementById("home-view").hidden = true;
    document.getElementById("reader-view").hidden = false;
    document.getElementById("read-progress").classList.add("is-visible");

    document.getElementById("reader-date").textContent = essay.date;
    document.getElementById("reader-cat").textContent = (essay.tags || [essay.category]).join(" / ");
    document.getElementById("reader-time").textContent = `${essay.readTime} read`;
    document.getElementById("reader-title").textContent = essay.title;

    const featEl = document.getElementById("reader-feature");
    if (essay.featureImage) {
      const [width, height] = FEATURE_SIZES[essay.featureImage] || [2000, 1333];
      featEl.innerHTML = `<img src="${escapeHtml(essay.featureImage)}" alt="${escapeHtml(essay.title)}" loading="lazy" decoding="async" width="${width}" height="${height}">`;
      featEl.hidden = false;
    } else {
      featEl.innerHTML = "";
      featEl.hidden = true;
    }

    const bodyEl = document.getElementById("reader-body");
    renderBodyHtml(bodyEl, essay.bodyHtml);
    loadReaderAssets().then(() => {
      // Navigation may have replaced the body while the assets were loading.
      if (currentEssayId === essayId) window.BlogWidgets.mountAll(bodyEl);
      scheduleReadProgress();
    }).catch((error) => console.warn("Reader assets unavailable:", error));

    const tocAside = document.querySelector(".reader-toc");
    const tocList = document.getElementById("reader-toc-list");
    const toc = essay.toc || [];
    if (toc.length >= 2) {
      tocAside.style.display = "";
      tocList.innerHTML = toc
        .map((item) => `<li class="toc-l${item.level || 2}"><a href="#${item.id}">${escapeHtml(item.title)}</a></li>`)
        .join("");
    } else {
      tocAside.style.display = "none";
      tocList.innerHTML = "";
    }

    const idx = DATA.essays.findIndex((e) => e.id === essayId);
    const nextEssay = DATA.essays[(idx + 1) % DATA.essays.length];
    const nextBtn = document.getElementById("reader-next-btn");
    nextBtn.hidden = false;
    nextBtn.textContent = `下一篇：${nextEssay.title} →`;
    nextBtn.dataset.openEssay = nextEssay.id;

    window.scrollTo({ top: 0, behavior: "instant" });
    mountComments(`post/${essayId}`);
    triggerReaderReveal();
    startReadProgress();
  }

  function openAbout(pushHash = true) {
    const about = DATA.aboutPage;
    if (!about) return;

    currentEssayId = "__about__";
    document.title = `${about.title} · XnLemon's Blog`;
    if (pushHash && location.hash !== "#about") {
      history.pushState(null, "", "#about");
    }

    document.getElementById("home-view").hidden = true;
    document.getElementById("reader-view").hidden = false;
    document.getElementById("read-progress").classList.add("is-visible");

    document.getElementById("reader-date").textContent = about.date;
    document.getElementById("reader-cat").textContent = "About";
    document.getElementById("reader-time").textContent = "XnLemon / Nene7ko_";
    document.getElementById("reader-title").textContent = about.title;
    document.getElementById("reader-feature").hidden = true;
    renderBodyHtml(document.getElementById("reader-body"), about.bodyHtml);
    document.querySelector(".reader-toc").style.display = "none";
    document.getElementById("reader-next-btn").hidden = true;

    window.scrollTo({ top: 0, behavior: "instant" });
    hideComments();
    triggerReaderReveal();
    startReadProgress();
  }

  function closeReader(scrollToAnchor, pushHash = true) {
    stopReadProgress();
    hideComments();
    currentEssayId = null;
    document.title = "XnLemon's Blog";
    if (pushHash && (location.hash.startsWith("#post/") || location.hash === "#about" || location.pathname !== "/")) {
      history.pushState(null, "", scrollToAnchor || "/");
    }
    document.getElementById("reader-view").hidden = true;
    document.getElementById("home-view").hidden = false;
    document.getElementById("read-progress").classList.remove("is-visible");

    if (scrollToAnchor) {
      const target = document.querySelector(scrollToAnchor);
      if (target) target.scrollIntoView({ behavior: "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function syncFromHash() {
    const h = location.hash || "";
    if (h.startsWith("#post/")) {
      const slug = decodeURIComponent(h.slice(6));
      openEssay(slug, false);
      return;
    }
    if (h === "#about") {
      openAbout(false);
      return;
    }
    const slug = location.pathname.replace(/^\/+|\/+$/g, "");
    if (slug === "about") {
      openAbout(false);
      return;
    }
    if (slug && DATA.essays.some((e) => e.id === slug)) {
      openEssay(slug, false);
      return;
    }
    if (currentEssayId) {
      closeReader(null, false);
    }
  }

  let readProgressFrame = 0;

  function scheduleReadProgress() {
    if (!currentEssayId || readProgressFrame) return;
    readProgressFrame = requestAnimationFrame(() => {
      readProgressFrame = 0;
      updateReadProgress();
    });
  }

  function startReadProgress() {
    window.addEventListener("scroll", scheduleReadProgress, { passive: true });
    window.addEventListener("resize", scheduleReadProgress, { passive: true });
    document.getElementById("reader-view").addEventListener("load", scheduleReadProgress, true);
    scheduleReadProgress();
  }

  function stopReadProgress() {
    window.removeEventListener("scroll", scheduleReadProgress);
    window.removeEventListener("resize", scheduleReadProgress);
    document.getElementById("reader-view").removeEventListener("load", scheduleReadProgress, true);
    cancelAnimationFrame(readProgressFrame);
    readProgressFrame = 0;
  }

  function updateReadProgress() {
    if (!currentEssayId) return;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.min(1, Math.max(0, window.scrollY / max));
    document.getElementById("read-progress-fill").style.transform = `scaleX(${pct})`;
  }

  /* ------------------------------------------------------------------------
     Command Palette (⌘K)
     ------------------------------------------------------------------------ */
  let modalReturnFocus = null;
  let modalScrollY = 0;

  function syncModalViewport() {
    const viewport = window.visualViewport;
    if (!viewport) return;
    document.documentElement.style.setProperty("--modal-height", `${viewport.height}px`);
    document.documentElement.style.setProperty("--modal-top", `${viewport.offsetTop}px`);
  }

  function showModal(modal, input) {
    if (!document.body.classList.contains("modal-open")) {
      modalReturnFocus = document.activeElement;
      modalScrollY = window.scrollY;
      // Fixed body also locks the background on iOS Safari.
      document.body.style.position = "fixed";
      document.body.style.top = `-${modalScrollY}px`;
      document.body.style.width = "100%";
      document.body.classList.add("modal-open");
      syncModalViewport();
      window.visualViewport?.addEventListener("resize", syncModalViewport);
      window.visualViewport?.addEventListener("scroll", syncModalViewport);
    }
    modal.hidden = false;
    requestAnimationFrame(() => input.focus({ preventScroll: true }));
  }

  function hideModal(modal) {
    modal.hidden = true;
    if (document.querySelector(".cmd-backdrop:not([hidden])")) return;
    document.body.classList.remove("modal-open");
    window.visualViewport?.removeEventListener("resize", syncModalViewport);
    window.visualViewport?.removeEventListener("scroll", syncModalViewport);
    document.documentElement.style.removeProperty("--modal-height");
    document.documentElement.style.removeProperty("--modal-top");
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.width = "";
    window.scrollTo({ top: modalScrollY, behavior: "instant" });
    modalReturnFocus?.focus({ preventScroll: true });
  }

  function openCmd() {
    const modal = document.getElementById("cmd-modal");
    const input = document.getElementById("cmd-input");
    input.value = "";
    renderCmdList("");
    showModal(modal, input);
  }

  function closeCmd() {
    hideModal(document.getElementById("cmd-modal"));
  }

  function renderCmdList(query) {
    const q = (query || "").trim().toLowerCase();
    const items = [
      { label: "碎片 · 此刻碎片", meta: "导航", run: () => closeReader("#fragments") },
      { label: "文字 · 文字与思考", meta: "导航", run: () => closeReader("#journal") },
      { label: "展馆 · 小作品", meta: "导航", run: () => closeReader("#exhibits") }
    ];

    DATA.essays.forEach((e) => {
      items.push({
        label: `阅读 · ${e.title}`,
        meta: e.category,
        run: () => openEssay(e.id)
      });
    });

    if (DATA.aboutPage) {
      items.push({
        label: `关于 · ${DATA.aboutPage.title}`,
        meta: "Page",
        run: () => openAbout()
      });
    }

    if (musicState.tracks.length > 0) {
      items.push({
        label: musicState.playing ? "暂停背景音乐" : "播放背景音乐",
        meta: "Music",
        run: () => musicTogglePlay()
      });
      if (musicState.tracks.length > 1) {
        items.push({
          label: "切换下一首背景音乐",
          meta: "Music",
          run: () => musicStep(1)
        });
      }
    }

    items.push({
      label: "重播顶部小签名 · XnLemon ♥",
      meta: "Action",
      run: () => playSignature()
    });

    items.push({
      label: lampEnabled ? "关闭鼠标跟随微光" : "开启鼠标跟随微光",
      meta: "Visual",
      run: () => {
        lampEnabled = !lampEnabled;
        document.body.classList.toggle("lamp-off", !lampEnabled);
      }
    });

    items.push({
      label: isOwner ? "退出主人模式 · 锁定碎片发布" : "主人登录 · 解锁碎片发布",
      meta: "Auth",
      run: () => {
        if (isOwner) {
          logoutOwner();
        } else {
          openOwnerModal();
        }
      }
    });

    const filtered = q
      ? items.filter((it) => it.label.toLowerCase().includes(q) || it.meta.toLowerCase().includes(q))
      : items;

    const listEl = document.getElementById("cmd-list");
    listEl.innerHTML = filtered
      .map(
        (it, i) => `
        <button class="cmd-item" data-cmd-idx="${i}">
          <span>${escapeHtml(it.label)}</span>
          <small>${escapeHtml(it.meta)}</small>
        </button>
      `
      )
      .join("");

    listEl._handlers = filtered;
  }

  /* ------------------------------------------------------------------------
     Live Clock & Ambient Cursor Lamp
     ------------------------------------------------------------------------ */
  function updateClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const el = document.getElementById("live-clock");
    if (el) el.textContent = `${hh}:${mm}`;
  }

  function formatAgo(sec) {
    if (!sec || sec < 60) return "刚刚";
    if (sec < 3600) return `${Math.floor(sec / 60)} 分钟前`;
    if (sec < 86400) return `${Math.floor(sec / 3600)} 小时前`;
    return `${Math.floor(sec / 86400)} 天前`;
  }

  async function fetchLiveStatus() {
    const dotEl = document.getElementById("live-status-dot");
    const textEl = document.getElementById("live-status-text");
    if (!dotEl || !textEl) return;

    try {
      const res = await fetch(STATUS_API, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const s = await res.json();

      dotEl.className = `status-dot is-${s.presence || "offline"}`;

      const parts = [];
      if (s.presence === "offline") {
        const ago = s.updatedAt ? `${formatAgo(s.ageSec)}活跃` : "休息中";
        parts.push(`离线 · ${ago}`);
      } else {
        const mainText = s.app ? `${escapeHtml(s.activity)} <span class="status-sub-pill">(${escapeHtml(s.app)})</span>` : escapeHtml(s.activity || "正在电脑前");
        parts.push(mainText);
        if (s.battery != null) {
          const chargeMark = s.charging ? "⚡" : "";
          parts.push(`<span class="status-sub-pill">Mac ${chargeMark}${Number(s.battery)}%</span>`);
        }
        if (s.music) {
          parts.push(`<span class="status-music">♪ ${escapeHtml(s.music)}</span>`);
        }
      }

      textEl.innerHTML = parts.map((part) => `<span class="status-item">${part}</span>`).join(` <span class="status-sep" aria-hidden="true">·</span> `);
    } catch (_) {
      dotEl.className = "status-dot is-offline";
      textEl.textContent = "仍在热爱里慢慢写字";
    }
  }

  function initCursorLamp() {
    const lamp = document.getElementById("cursor-lamp");
    if (!lamp || navigator.maxTouchPoints > 0 ||
        window.matchMedia("(hover: none), (pointer: coarse), (prefers-reduced-motion: reduce)").matches) return;
    let tx = window.innerWidth * 0.56;
    let ty = 240;
    let cx = tx;
    let cy = ty;
    let frame = 0;

    function loop() {
      frame = 0;
      if (document.hidden || !lampEnabled) return;
      cx += (tx - cx) * 0.085;
      cy += (ty - cy) * 0.085;
      const settled = Math.abs(tx - cx) < 0.1 && Math.abs(ty - cy) < 0.1;
      if (settled) { cx = tx; cy = ty; }
      lamp.style.transform = `translate3d(${cx - 240}px, ${cy - 240}px, 0)`;
      if (!settled) frame = requestAnimationFrame(loop);
    }

    function start() {
      if (!frame && !document.hidden && lampEnabled) frame = requestAnimationFrame(loop);
    }

    window.addEventListener("mousemove", (e) => {
      tx = e.clientX;
      ty = e.clientY;
      document.body.classList.add("lamp-ready");
      start();
    }, { passive: true });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (document.body.classList.contains("lamp-ready")) {
        start();
      }
    });
  }

  function openOwnerModal() {
    const modal = document.getElementById("owner-modal");
    const input = document.getElementById("owner-token-input");
    const err = document.getElementById("owner-auth-err");
    err.textContent = "";
    input.value = "";
    showModal(modal, input);
  }

  function closeOwnerModal() {
    hideModal(document.getElementById("owner-modal"));
  }

  /* ------------------------------------------------------------------------
     Persistent Floating Music Player (Auto-scanned from /var/www/music)
     ------------------------------------------------------------------------ */
  const musicState = {
    tracks: [],
    index: 0,
    playing: false,
    mode: "list", // list | one | shuffle
    seeking: false,
    loadedUrl: "",
    lyrics: [],
    lyricIdx: -2,
    lyricsForUrl: "",
    lyricCache: new Map()
  };

  function parseLrc(raw) {
    const map = new Map();
    const tagRe = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
    for (const line of String(raw || "").split(/\r?\n/)) {
      const times = [];
      let m;
      tagRe.lastIndex = 0;
      while ((m = tagRe.exec(line)) !== null) {
        const min = Number(m[1]);
        const sec = Number(m[2]);
        const frac = m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0;
        times.push(min * 60 + sec + frac);
      }
      if (!times.length) continue;
      const text = line.replace(tagRe, "").trim();
      if (!text) continue;
      for (const t of times) {
        const key = Math.round(t * 100);
        const prev = map.get(key);
        map.set(key, prev ? { time: prev.time, text: `${prev.text}\n${text}` } : { time: t, text });
      }
    }
    return [...map.values()].sort((a, b) => a.time - b.time);
  }

  function buildLyricsDOM() {
    const box = document.getElementById("music-lyrics");
    const trackEl = document.getElementById("music-lyrics-track");
    if (!box || !trackEl) return;
    const lines = musicState.lyrics;
    if (!lines.length) {
      box.hidden = true;
      trackEl.innerHTML = "";
      trackEl.style.transform = "translate3d(0, 0, 0)";
      musicState.lyricIdx = -2;
      return;
    }
    box.hidden = false;
    trackEl.innerHTML = lines
      .map(
        (line, i) =>
          `<button class="music-lyric-line" type="button" data-lyric-idx="${i}">${escapeHtml(line.text)}</button>`
      )
      .join("");
    musicState.lyricIdx = -2;
  }

  function scrollLyricsTo(idx, force = false) {
    const box = document.getElementById("music-lyrics");
    const trackEl = document.getElementById("music-lyrics-track");
    if (!box || !trackEl || box.hidden) return;
    const targetIdx = idx >= 0 ? idx : 0;
    const lineEl = trackEl.children[targetIdx];
    if (!lineEl) return;
    const viewH = box.clientHeight;
    if (!viewH) return;
    const offset = Math.max(0, lineEl.offsetTop + lineEl.offsetHeight / 2 - viewH / 2);
    if (force) {
      trackEl.style.transition = "none";
      trackEl.style.transform = `translate3d(0, ${-offset}px, 0)`;
      void trackEl.offsetHeight;
      trackEl.style.transition = "";
    } else {
      trackEl.style.transform = `translate3d(0, ${-offset}px, 0)`;
    }
  }

  function renderLyricsLine(sec, forceScroll = false) {
    const box = document.getElementById("music-lyrics");
    const trackEl = document.getElementById("music-lyrics-track");
    if (!box || !trackEl) return;

    const lines = musicState.lyrics;
    if (!lines.length) {
      box.hidden = true;
      musicState.lyricIdx = -2;
      return;
    }
    box.hidden = false;

    const t = (Number.isFinite(sec) ? sec : 0) + 0.15;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= t) idx = i;
      else break;
    }
    if (!forceScroll && idx === musicState.lyricIdx) return;

    const prevEl = musicState.lyricIdx >= 0 ? trackEl.children[musicState.lyricIdx] : null;
    if (prevEl) prevEl.classList.remove("is-active");
    musicState.lyricIdx = idx;

    const curEl = idx >= 0 ? trackEl.children[idx] : null;
    if (curEl) curEl.classList.add("is-active");
    scrollLyricsTo(idx, forceScroll);
  }

  async function loadTrackLyrics(track) {
    const box = document.getElementById("music-lyrics");
    if (!track || !track.lyrics) {
      musicState.lyrics = [];
      musicState.lyricIdx = -2;
      musicState.lyricsForUrl = "";
      if (box) box.hidden = true;
      return;
    }
    const url = resolveMediaUrl(track.lyrics);
    if (musicState.lyricsForUrl === url && musicState.lyrics.length) {
      const audio = document.getElementById("music-audio");
      renderLyricsLine(audio ? audio.currentTime : 0, true);
      return;
    }
    musicState.lyricsForUrl = url;
    musicState.lyricIdx = -2;

    if (musicState.lyricCache.has(url)) {
      musicState.lyrics = musicState.lyricCache.get(url);
      buildLyricsDOM();
      const audio = document.getElementById("music-audio");
      renderLyricsLine(audio ? audio.currentTime : 0, true);
      return;
    }

    try {
      const res = await fetch(url, { cache: "force-cache" });
      if (!res.ok) throw new Error("lrc fetch failed");
      const parsed = parseLrc(await res.text());
      musicState.lyricCache.set(url, parsed);
      if (musicState.lyricsForUrl === url) {
        musicState.lyrics = parsed;
        buildLyricsDOM();
        const audio = document.getElementById("music-audio");
        renderLyricsLine(audio ? audio.currentTime : 0, true);
      }
    } catch (_) {
      if (musicState.lyricsForUrl === url) {
        musicState.lyrics = [];
        buildLyricsDOM();
      }
    }
  }

  function resolveMediaUrl(u) {
    if (!u) return "";
    if (/^https?:\/\//i.test(u)) return u;
    return `${MEDIA_ORIGIN}${u.startsWith("/") ? "" : "/"}${u}`;
  }

  function formatDuration(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function setMusicPanelOpen(open) {
    const dock = document.getElementById("music-player");
    const panel = document.getElementById("music-panel");
    const btn = document.getElementById("music-expand-btn");
    if (!dock || !panel || !btn) return;
    panel.hidden = !open;
    dock.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && musicState.lyrics.length) {
      const audio = document.getElementById("music-audio");
      requestAnimationFrame(() => renderLyricsLine(audio ? audio.currentTime : 0, true));
    }
  }

  function updateMusicModeUI() {
    const btn = document.getElementById("music-mode-btn");
    if (!btn) return;
    const labels = { list: ["↻", "列表循环"], one: ["1", "单曲循环"], shuffle: ["⇄", "随机播放"] };
    const [glyph, title] = labels[musicState.mode] || labels.list;
    btn.textContent = glyph;
    btn.title = title;
    btn.classList.toggle("is-active", musicState.mode !== "list");
  }

  function updateMediaSession(track) {
    if (!("mediaSession" in navigator) || !track) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title || "XnLemon Music",
        artist: track.artist || "XnLemon's Blog",
        artwork: track.cover ? [{ src: resolveMediaUrl(track.cover) }] : []
      });
    } catch (_) {}
  }

  function renderMusicUI() {
    const dock = document.getElementById("music-player");
    const pillTitle = document.getElementById("music-pill-title");
    const panelTitle = document.getElementById("music-panel-title");
    const panelArtist = document.getElementById("music-panel-artist");
    const coverEl = document.getElementById("music-cover");
    const listEl = document.getElementById("music-list");
    const seekEl = document.getElementById("music-seek");
    if (!dock || !listEl) return;

    dock.classList.toggle("is-playing", musicState.playing);

    if (!musicState.tracks.length) {
      pillTitle.textContent = "音乐盒";
      panelTitle.textContent = "音乐盒";
      panelArtist.textContent = "";
      coverEl.innerHTML = "♪";
      seekEl.disabled = true;
      seekEl.value = "0";
      document.getElementById("music-cur").textContent = "0:00";
      document.getElementById("music-dur").textContent = "0:00";
      listEl.innerHTML = "";
      listEl.hidden = true;
      return;
    }

    listEl.hidden = false;

    const track = musicState.tracks[musicState.index] || musicState.tracks[0];
    pillTitle.textContent = track.title;
    panelTitle.textContent = track.title;
    panelArtist.textContent = track.artist || `共 ${musicState.tracks.length} 首`;
    seekEl.disabled = false;
    coverEl.innerHTML = track.cover
      ? `<img src="${escapeHtml(resolveMediaUrl(track.cover))}" alt="" loading="lazy" decoding="async">`
      : "♪";

    listEl.innerHTML = musicState.tracks
      .map(
        (t, idx) => `
        <button class="music-track-item ${idx === musicState.index ? "is-current" : ""}" type="button" data-music-idx="${idx}" role="listitem">
          <span class="music-track-idx">${idx === musicState.index && musicState.playing ? "♪" : String(idx + 1).padStart(2, "0")}</span>
          <span class="music-track-name">${escapeHtml(t.title)}</span>
          <span class="music-track-sub">${escapeHtml(t.artist || "")}</span>
        </button>
      `
      )
      .join("");

    const activeRow = listEl.querySelector(".music-track-item.is-current");
    const panel = document.getElementById("music-panel");
    if (activeRow && panel && !panel.hidden) {
      activeRow.scrollIntoView({ block: "nearest" });
    }
  }

  function loadAndPlayTrack(idx, autoPlay = true) {
    const audio = document.getElementById("music-audio");
    if (!audio || !musicState.tracks.length) return;
    musicState.index = ((idx % musicState.tracks.length) + musicState.tracks.length) % musicState.tracks.length;
    const track = musicState.tracks[musicState.index];
    const url = resolveMediaUrl(track.url);
    if (musicState.loadedUrl !== url) {
      musicState.loadedUrl = url;
      audio.src = url;
      document.getElementById("music-seek").value = "0";
      document.getElementById("music-cur").textContent = "0:00";
      document.getElementById("music-dur").textContent = "0:00";
    }
    updateMediaSession(track);
    loadTrackLyrics(track);
    if (autoPlay) {
      audio.play().then(() => {
        musicState.playing = true;
        renderMusicUI();
      }).catch(() => {
        musicState.playing = false;
        renderMusicUI();
      });
    } else {
      renderMusicUI();
    }
  }

  function musicTogglePlay() {
    const audio = document.getElementById("music-audio");
    if (!audio) return;
    if (!musicState.tracks.length) {
      setMusicPanelOpen(true);
      fetchMusicTracks();
      return;
    }
    if (!musicState.loadedUrl) {
      loadAndPlayTrack(musicState.index, true);
      return;
    }
    if (audio.paused) {
      audio.play().then(() => {
        musicState.playing = true;
        renderMusicUI();
      }).catch(() => {});
    } else {
      audio.pause();
      musicState.playing = false;
      renderMusicUI();
    }
  }

  function musicStep(delta) {
    if (!musicState.tracks.length) return;
    if (musicState.mode === "shuffle" && musicState.tracks.length > 1) {
      let next = musicState.index;
      while (next === musicState.index) {
        next = Math.floor(Math.random() * musicState.tracks.length);
      }
      loadAndPlayTrack(next, true);
      return;
    }
    loadAndPlayTrack(musicState.index + delta, true);
  }

  async function fetchMusicTracks() {
    try {
      const res = await fetch(MUSIC_API, { cache: "no-store" });
      if (!res.ok) return;
      const body = await res.json();
      if (Array.isArray(body.tracks)) {
        const prevId = musicState.tracks[musicState.index]?.id;
        musicState.tracks = body.tracks;
        const kept = prevId ? body.tracks.findIndex((t) => t.id === prevId) : -1;
        musicState.index = kept >= 0 ? kept : 0;
        renderMusicUI();
        if (body.tracks.length) loadTrackLyrics(body.tracks[musicState.index]);
      }
    } catch (_) {
      renderMusicUI();
    }
  }

  function initMusicPlayer() {
    const audio = document.getElementById("music-audio");
    const dock = document.getElementById("music-player");
    const seek = document.getElementById("music-seek");
    const volSlider = document.getElementById("music-volume");
    const volPct = document.getElementById("music-vol-pct");
    if (!audio || !dock || !seek) return;

    const VOL_KEY = "xnlemon_music_vol_v1";
    const applyVolume = (val) => {
      const v = Math.min(1, Math.max(0, Number.isFinite(val) ? val : 0.7));
      audio.volume = v;
      audio.muted = v === 0;
      if (volSlider) volSlider.value = String(v);
      if (volPct) volPct.textContent = `${Math.round(v * 100)}%`;
    };
    let savedVol = 0.7;
    try {
      const raw = localStorage.getItem(VOL_KEY);
      if (raw !== null && raw !== "") savedVol = Number(raw);
    } catch (_) {}
    applyVolume(savedVol);

    if (volSlider) {
      volSlider.addEventListener("input", () => {
        const v = Number(volSlider.value);
        applyVolume(v);
        try {
          localStorage.setItem(VOL_KEY, String(v));
        } catch (_) {}
      });
    }

    renderMusicUI();
    updateMusicModeUI();
    fetchMusicTracks();

    audio.addEventListener("timeupdate", () => {
      if (musicState.seeking || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
      seek.value = String((audio.currentTime / audio.duration) * 100);
      document.getElementById("music-cur").textContent = formatDuration(audio.currentTime);
      document.getElementById("music-dur").textContent = formatDuration(audio.duration);
      renderLyricsLine(audio.currentTime);
    });

    audio.addEventListener("loadedmetadata", () => {
      document.getElementById("music-dur").textContent = formatDuration(audio.duration);
    });

    audio.addEventListener("play", () => {
      musicState.playing = true;
      renderMusicUI();
    });

    audio.addEventListener("pause", () => {
      musicState.playing = false;
      renderMusicUI();
    });

    audio.addEventListener("ended", () => {
      if (musicState.mode === "one") {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else {
        musicStep(1);
      }
    });

    seek.addEventListener("input", () => {
      musicState.seeking = true;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        const target = (Number(seek.value) / 100) * audio.duration;
        document.getElementById("music-cur").textContent = formatDuration(target);
      }
    });

    seek.addEventListener("change", () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = (Number(seek.value) / 100) * audio.duration;
        renderLyricsLine(audio.currentTime);
      }
      musicState.seeking = false;
    });

    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.setActionHandler("play", () => musicTogglePlay());
        navigator.mediaSession.setActionHandler("pause", () => musicTogglePlay());
        navigator.mediaSession.setActionHandler("previoustrack", () => musicStep(-1));
        navigator.mediaSession.setActionHandler("nexttrack", () => musicStep(1));
      } catch (_) {}
    }

    dock.addEventListener("click", (e) => {
      if (e.target.closest("#music-toggle-btn") || e.target.closest("#music-panel-play-btn")) {
        musicTogglePlay();
        return;
      }
      if (e.target.closest("#music-expand-btn")) {
        const panel = document.getElementById("music-panel");
        setMusicPanelOpen(panel.hidden);
        return;
      }
      if (e.target.closest("#music-close-btn")) {
        setMusicPanelOpen(false);
        return;
      }
      if (e.target.closest("#music-prev-btn")) {
        musicStep(-1);
        return;
      }
      if (e.target.closest("#music-next-btn")) {
        musicStep(1);
        return;
      }
      if (e.target.closest("#music-mode-btn")) {
        const order = ["list", "one", "shuffle"];
        musicState.mode = order[(order.indexOf(musicState.mode) + 1) % order.length];
        updateMusicModeUI();
        return;
      }
      if (e.target.closest("#music-refresh-btn")) {
        fetchMusicTracks();
        return;
      }
      const lyricBtn = e.target.closest("[data-lyric-idx]");
      if (lyricBtn) {
        const line = musicState.lyrics[Number(lyricBtn.dataset.lyricIdx)];
        if (line && musicState.tracks.length) {
          if (!musicState.loadedUrl) loadAndPlayTrack(musicState.index, true);
          audio.currentTime = line.time;
          renderLyricsLine(line.time, false);
          if (audio.paused) audio.play().catch(() => {});
        }
        return;
      }
      const item = e.target.closest("[data-music-idx]");
      if (item) {
        loadAndPlayTrack(Number(item.dataset.musicIdx), true);
      }
    });

    document.addEventListener("click", (e) => {
      const panel = document.getElementById("music-panel");
      if (panel && !panel.hidden && !dock.contains(e.target)) {
        setMusicPanelOpen(false);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Boot & Events
     ------------------------------------------------------------------------ */
  function init() {
    renderFragments();
    renderEssayFilters();
    renderEssays();
    updateClock();
    setInterval(updateClock, 15000);
    fetchLiveStatus();
    fetchCloudFragments();
    fetchSparks();
    initMusicPlayer();
    setInterval(() => {
      if (!document.hidden) fetchLiveStatus();
    }, 30000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        fetchLiveStatus();
        fetchCloudFragments();
      }
    });
    initCursorLamp();
    playSignature();
    updateSparkUI();

    // Silently re-verify saved owner token on load
    const savedTok = getSavedToken();
    if (savedTok) {
      verifyOwnerToken(savedTok).then((ok) => {
        isOwner = ok;
        if (!ok) setSavedToken("");
        updateOwnerUI();
      });
    }

    document.getElementById("owner-auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = document.getElementById("owner-token-input");
      const err = document.getElementById("owner-auth-err");
      const btn = document.getElementById("owner-auth-submit");
      const pw = input.value;
      if (!pw) return;
      btn.disabled = true;
      btn.textContent = "登录中…";
      err.textContent = "";
      const res = await loginWithPassword(pw);
      btn.disabled = false;
      btn.textContent = "登录并解锁";
      if (res.ok && res.token) {
        setSavedToken(res.token);
        isOwner = true;
        updateOwnerUI();
        closeOwnerModal();
      } else if (res.status === 429 || res.locked) {
        err.textContent = `尝试次数过多，已锁定（约 ${formatWait(res.retryAfterSec)} 后再试）`;
      } else if (res.status === 401) {
        const left = typeof res.remainingAttempts === "number" ? `，还可重试 ${res.remainingAttempts} 次` : "";
        err.textContent = `密码不正确${left}`;
      } else {
        err.textContent = "网络异常，请稍后再试";
      }
    });

    document.addEventListener("click", async (e) => {
      const catBtn = e.target.closest("[data-category]");
      if (catBtn) {
        currentCategory = catBtn.dataset.category;
        const essayList = document.getElementById("essay-list");
        if (essayList) essayList.style.setProperty("--list-delay", "0s");
        renderEssayFilters();
        renderEssays();
        return;
      }

      const fragTagBtn = e.target.closest("[data-frag-tag]");
      if (fragTagBtn) {
        selectedFragTag = fragTagBtn.dataset.fragTag;
        document.querySelectorAll("[data-frag-tag]").forEach((b) => {
          b.classList.toggle("is-active", b.dataset.fragTag === selectedFragTag);
        });
        return;
      }

      if (e.target.closest("[data-open-about]")) {
        e.preventDefault();
        openAbout();
        return;
      }

      const essayEl = e.target.closest("[data-open-essay]");
      if (essayEl && !e.target.closest("[data-del-frag]")) {
        openEssay(essayEl.dataset.openEssay);
        return;
      }

      const tocLink = e.target.closest("#reader-toc-list a[href^='#']");
      if (tocLink) {
        // Keep the article route in the hash. Some heading IDs are already percent-encoded.
        e.preventDefault();
        const heading = document.getElementById(tocLink.getAttribute("href").slice(1));
        if (heading && document.getElementById("reader-body").contains(heading)) {
          heading.scrollIntoView();
        }
        return;
      }

      const navAnchor = e.target.closest("[data-nav-section]");
      if (navAnchor) {
        e.preventDefault();
        closeReader(navAnchor.dataset.navSection);
        return;
      }

      if (e.target.closest("#nav-sig-btn")) {
        closeReader();
        playSignature();
        return;
      }

      if (e.target.closest("[data-go-home]")) {
        closeReader();
        return;
      }

      const sparkBtn = e.target.closest("[data-add-spark]");
      if (sparkBtn) {
        addSpark();
        sparkBtn.classList.add("is-popped");
        setTimeout(() => sparkBtn.classList.remove("is-popped"), 160);
        return;
      }

      if (e.target.closest("#open-composer-btn")) {
        if (!isOwner) return;
        const box = document.getElementById("composer-box");
        box.hidden = !box.hidden;
        if (!box.hidden) document.getElementById("composer-input").focus();
        return;
      }

      const delFragBtn = e.target.closest("[data-del-frag]");
      if (delFragBtn) {
        e.stopPropagation();
        if (!isOwner) return;
        await deleteCloudFragment(delFragBtn.dataset.delFrag);
        return;
      }

      if (e.target.closest("#save-fragment-btn")) {
        if (!isOwner) return;
        const input = document.getElementById("composer-input");
        const btn = document.getElementById("save-fragment-btn");
        const val = input.value.trim();
        if (!val) return;
        btn.disabled = true;
        btn.textContent = "发布中…";
        const ok = await publishCloudFragment(val, selectedFragTag);
        btn.disabled = false;
        btn.textContent = "发布到云端";
        if (ok) {
          input.value = "";
          document.getElementById("composer-box").hidden = true;
        }
        return;
      }

      if (e.target.closest("#open-cmd-btn")) {
        openCmd();
        return;
      }

      if (e.target.closest("#close-owner-modal") || e.target === document.getElementById("owner-modal")) {
        closeOwnerModal();
        return;
      }

      const cmdItem = e.target.closest("[data-cmd-idx]");
      if (cmdItem) {
        const listEl = document.getElementById("cmd-list");
        const handler = listEl._handlers && listEl._handlers[Number(cmdItem.dataset.cmdIdx)];
        closeCmd();
        if (handler) handler.run();
        return;
      }

      if (e.target.closest("#close-cmd-modal") || e.target === document.getElementById("cmd-modal")) {
        closeCmd();
      }
    });

    document.getElementById("cmd-input").addEventListener("input", (e) => {
      renderCmdList(e.target.value);
    });

    document.addEventListener("keydown", (e) => {
      const modal = document.querySelector(".cmd-backdrop:not([hidden])");
      if (modal && e.key === "Tab") {
        const targets = [...modal.querySelectorAll("button, input, [tabindex='0']")].filter((el) => !el.disabled && el.getClientRects().length);
        const first = targets[0], last = targets[targets.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
        return;
      }
      const essayRow = e.target.closest(".essay-row");
      if (!modal && essayRow && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        openEssay(essayRow.dataset.openEssay);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const modal = document.getElementById("cmd-modal");
        modal.hidden ? openCmd() : closeCmd();
      } else if (e.key === "Escape") {
        const ownerModal = document.getElementById("owner-modal");
        const cmdModal = document.getElementById("cmd-modal");
        const musicPanel = document.getElementById("music-panel");
        if (!ownerModal.hidden) {
          closeOwnerModal();
        } else if (!cmdModal.hidden) {
          closeCmd();
        } else if (musicPanel && !musicPanel.hidden) {
          setMusicPanelOpen(false);
        } else if (currentEssayId) {
          closeReader();
        }
      }
    });

    window.addEventListener("hashchange", syncFromHash);
    syncFromHash();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
