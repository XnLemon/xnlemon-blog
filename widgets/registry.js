/* ==========================================================================
   XnLemon Interactive Article Micro-Widgets Registry
   Mounts interactive explorable explanations into <div data-widget="...">
   ========================================================================== */

(function () {
  "use strict";

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ------------------------------------------------------------------------
     WIDGET 1: Cordis Spatiotemporal Composability (LIFO Teardown & State Machine)
     ------------------------------------------------------------------------ */
  function mountCordisLifo(host) {
    const effects = [
      { id: "e1", label: "1. registerRoute('/auth')", owner: "AuthService" },
      { id: "e2", label: "2. pool.connect(db)", owner: "AuthService" },
      { id: "e3", label: "3. on('login', sync)", owner: "SessionPlugin" },
      { id: "e4", label: "4. setInterval(heartbeat)", owner: "AuditPlugin" }
    ];

    host.className = "xwidget";
    host.innerHTML = `
      <div class="xwidget-head">
        <span class="xwidget-title"><span class="xwidget-dot"></span>INTERACTIVE · CORDIS LIFO 回程票与空间依赖模拟器</span>
        <div class="xwidget-controls">
          <button class="xwidget-btn is-active" data-cordis-act="mount">① 正常挂载</button>
          <button class="xwidget-btn is-accent" data-cordis-act="unload">② 热卸载 AuthService</button>
          <button class="xwidget-btn" data-cordis-act="hotswap">③ 热更新重连</button>
        </div>
      </div>

      <div class="xwidget-grid-2">
        <div class="xwidget-pane">
          <div class="xwidget-pane-label">SPATIAL · 空间依赖树</div>
          <div class="cordis-node is-active" data-cnode="core">
            <span><b>Core Runtime</b></span>
            <span class="cordis-badge">Active</span>
          </div>
          <div class="cordis-node is-active" data-cnode="auth" style="margin-left:14px">
            <span>↳ <b>AuthService</b> <small style="color:var(--ink-3)">provider</small></span>
            <span class="cordis-badge">Active</span>
          </div>
          <div class="cordis-node is-active" data-cnode="session" style="margin-left:28px">
            <span>↳ <b>SessionPlugin</b> <small style="color:var(--ink-3)">uses auth</small></span>
            <span class="cordis-badge">Active</span>
          </div>
          <div class="cordis-node is-active" data-cnode="audit" style="margin-left:28px">
            <span>↳ <b>AuditPlugin</b> <small style="color:var(--ink-3)">uses auth</small></span>
            <span class="cordis-badge">Active</span>
          </div>
        </div>

        <div class="xwidget-pane">
          <div class="xwidget-pane-label">TEMPORAL · LIFO 副作用回程票栈（后进先出）</div>
          ${effects
            .slice()
            .reverse()
            .map(
              (ef) => `
              <div class="lifo-item" data-ceff="${ef.id}">
                <span>${ef.label}</span>
                <span data-ceff-st style="color:var(--fig-sage)">● held</span>
              </div>
            `
            )
            .join("")}
        </div>
      </div>

      <div class="state-strip" data-cstates>
        <span>STATE MACHINE:</span>
        <span class="state-pill" data-cst="Idle">Idle</span>→
        <span class="state-pill" data-cst="Activating">Activating</span>→
        <span class="state-pill is-cur" data-cst="Active">Active</span>→
        <span class="state-pill" data-cst="Disposing">Disposing</span>→
        <span class="state-pill" data-cst="Disposed">Disposed</span>
      </div>
      <div class="xwidget-caption" data-clog>当前状态：所有服务与插件处于 Active 状态，4 项副作用均持有可逆回程票（dispose callback）。点击「热卸载 AuthService」观察依赖如何按拓扑挂起、副作用如何按 LIFO 倒序回收。</div>
    `;

    let runId = 0;

    function setNode(key, stateCls, badgeText) {
      const el = host.querySelector(`[data-cnode="${key}"]`);
      if (!el) return;
      el.className = `cordis-node ${stateCls}`;
      el.querySelector(".cordis-badge").textContent = badgeText;
    }

    function setStatePill(name) {
      host.querySelectorAll("[data-cst]").forEach((el) => {
        el.classList.toggle("is-cur", el.dataset.cst === name);
      });
    }

    function setEffect(id, cls, text, color) {
      const el = host.querySelector(`[data-ceff="${id}"]`);
      if (!el) return;
      el.className = `lifo-item ${cls}`;
      const st = el.querySelector("[data-ceff-st]");
      st.textContent = text;
      st.style.color = color || "var(--ink-3)";
    }

    function setLog(msg) {
      host.querySelector("[data-clog]").textContent = msg;
    }

    function resetActive() {
      ["core", "auth", "session", "audit"].forEach((k) => setNode(k, "is-active", "Active"));
      ["e1", "e2", "e3", "e4"].forEach((id) => setEffect(id, "", "● held", "var(--fig-sage)"));
      setStatePill("Active");
      setLog("所有依赖已就绪（Active），4 项副作用已登记可逆回程票。");
    }

    async function runUnload(myRun) {
      setStatePill("Disposing");
      setLog("① 检测到 AuthService 卸载：先逆拓扑通知依赖方 AuditPlugin & SessionPlugin 退出，绝不留下悬空引用…");
      setNode("audit", "is-disposing", "Disposing");
      setNode("session", "is-disposing", "Disposing");
      await sleep(360);
      if (runId !== myRun) return;

      // LIFO pop 4 -> 3 -> 2 -> 1
      const seq = [
        ["e4", "audit", "释放 Timer（LIFO #1）"],
        ["e3", "session", "解绑 Event Listener（LIFO #2）"],
        ["e2", "auth", "关闭数据库连接句柄（LIFO #3）"],
        ["e1", null, "注销 HTTP 路由（LIFO #4）"]
      ];

      for (const [eid, nodeKey, msg] of seq) {
        if (runId !== myRun) return;
        setEffect(eid, "is-popping", "↩ disposing", "var(--fig-accent-text)");
        if (nodeKey === "auth") setNode("auth", "is-disposing", "Disposing");
        setLog(`② LIFO 回程票执行：${msg}`);
        await sleep(420);
        if (runId !== myRun) return;
        setEffect(eid, "is-released", "✓ disposed", "var(--ink-3)");
        if (nodeKey) setNode(nodeKey, "is-disposed", "Disposed");
      }

      setStatePill("Disposed");
      setLog("✓ 卸载完成：AuthService 及其下游插件零泄漏退出，Core Runtime 全程未重启。");
    }

    async function runHotSwap(myRun) {
      await runUnload(myRun);
      if (runId !== myRun) return;
      await sleep(450);
      if (runId !== myRun) return;

      setStatePill("Activating");
      setLog("③ 载入新版本 AuthService v2：按正向顺序重建连接与路由，并自动唤醒等待该依赖的下游插件…");
      setNode("auth", "is-disposing", "Activating");
      for (const [eid, nodeKey] of [["e1", null], ["e2", "auth"], ["e3", "session"], ["e4", "audit"]]) {
        await sleep(320);
        if (runId !== myRun) return;
        setEffect(eid, "", "● held (v2)", "var(--fig-sage)");
        if (nodeKey) setNode(nodeKey, "is-active", nodeKey === "auth" ? "Active v2" : "Active");
      }
      setStatePill("Active");
      setLog("✓ 热更新完成：新版本 AuthService v2 与下游插件已无感恢复运行！");
    }

    host.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cordis-act]");
      if (!btn) return;
      runId += 1;
      const myRun = runId;
      host.querySelectorAll("[data-cordis-act]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");

      const act = btn.dataset.cordisAct;
      if (act === "mount") resetActive();
      else if (act === "unload") runUnload(myRun);
      else if (act === "hotswap") runHotSwap(myRun);
    });
  }

  /* ------------------------------------------------------------------------
     WIDGET 2: NeKiro Agent-RPC Flow + Contract Check + Trace Waterfall
     ------------------------------------------------------------------------ */
  function mountNekiroRpc(host) {
    let mismatch = false;
    let runId = 0;

    host.className = "xwidget";
    host.innerHTML = `
      <div class="xwidget-head">
        <span class="xwidget-title"><span class="xwidget-dot"></span>INTERACTIVE · NEKIRO AGENT-RPC 调用与 TRACE 链路</span>
        <div class="xwidget-controls">
          <button class="xwidget-btn is-accent" data-nekiro-act="invoke">▶ 发起一次调用</button>
          <button class="xwidget-btn" data-nekiro-act="toggle-contract">契约模式：v1.2 匹配</button>
        </div>
      </div>

      <div class="rpc-track">
        <div class="rpc-stage" data-nst="caller">
          <b>Caller Agent</b>
          <span>invoke("code.review")</span>
        </div>
        <div class="rpc-stage" data-nst="registry">
          <b>NeKiro Registry</b>
          <span>discover(capability)</span>
        </div>
        <div class="rpc-stage" data-nst="contract">
          <b>Contract Gate</b>
          <span data-nver>schema v1.2</span>
        </div>
        <div class="rpc-stage" data-nst="target">
          <b>Target Agent</b>
          <span>execute + return</span>
        </div>
      </div>

      <div class="trace-list">
        <div class="trace-row">
          <span>registry.discover</span>
          <div class="trace-bar-bg"><div class="trace-bar-fill" data-nbar="b1" style="left:0%;width:0%"></div></div>
          <span data-nms="b1">—</span>
        </div>
        <div class="trace-row">
          <span>contract.verify</span>
          <div class="trace-bar-bg"><div class="trace-bar-fill is-accent" data-nbar="b2" style="left:12%;width:0%"></div></div>
          <span data-nms="b2">—</span>
        </div>
        <div class="trace-row">
          <span>gateway.invoke</span>
          <div class="trace-bar-bg"><div class="trace-bar-fill" data-nbar="b3" style="left:20%;width:0%"></div></div>
          <span data-nms="b3">—</span>
        </div>
        <div class="trace-row">
          <span>agent.execute</span>
          <div class="trace-bar-bg"><div class="trace-bar-fill" data-nbar="b4" style="left:28%;width:0%"></div></div>
          <span data-nms="b4">—</span>
        </div>
      </div>

      <div class="xwidget-caption" data-nlog>点击「发起一次调用」，观察 Agent 化后的统一注册发现、版本契约校验与 Trace 追踪瀑布流。</div>
    `;

    function clearVisuals() {
      host.querySelectorAll("[data-nst]").forEach((el) => (el.className = "rpc-stage"));
      ["b1", "b2", "b3", "b4"].forEach((k) => {
        const bar = host.querySelector(`[data-nbar="${k}"]`);
        bar.style.width = "0%";
        bar.classList.remove("is-err");
        host.querySelector(`[data-nms="${k}"]`).textContent = "—";
      });
    }

    async function invoke(myRun) {
      clearVisuals();
      const setStage = (k, cls) => (host.querySelector(`[data-nst="${k}"]`).className = `rpc-stage ${cls}`);
      const setBar = (k, widthPct, msLabel, isErr) => {
        const bar = host.querySelector(`[data-nbar="${k}"]`);
        bar.style.width = `${widthPct}%`;
        if (isErr) bar.classList.add("is-err");
        host.querySelector(`[data-nms="${k}"]`).textContent = msLabel;
      };
      const setLog = (t) => (host.querySelector("[data-nlog]").textContent = t);

      setStage("caller", "is-lit");
      setLog("1/4 Caller Agent 发起能力调用：code.review…");
      await sleep(280);
      if (runId !== myRun) return;

      setStage("caller", "is-ok");
      setStage("registry", "is-lit");
      setBar("b1", 12, "4 ms");
      setLog("2/4 NeKiro Registry 按能力标签发现健康节点：reviewer-agent@1.2.4");
      await sleep(340);
      if (runId !== myRun) return;

      setStage("registry", "is-ok");
      setStage("contract", "is-lit");
      await sleep(320);
      if (runId !== myRun) return;

      if (mismatch) {
        setStage("contract", "is-err");
        setBar("b2", 10, "409", true);
        setLog("✕ 契约版本冲突（v2.0 ≠ v1.2）：网关在调用前直接拦截，保护下游 Agent 不被脏输入污染。");
        return;
      }

      setStage("contract", "is-ok");
      setBar("b2", 8, "2 ms");
      setBar("b3", 10, "3 ms");
      setStage("target", "is-lit");
      setLog("3/4 契约校验通过，网关透传 TraceID 路由至 Target Agent 执行…");
      await sleep(460);
      if (runId !== myRun) return;

      setStage("target", "is-ok");
      setBar("b4", 66, "48 ms");
      setLog("✓ 调用完成（总耗时 57 ms）：全链路已记入统一 Trace，就像调用一个标准 RPC 服务一样确定可控。");
    }

    host.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-nekiro-act]");
      if (!btn) return;
      const act = btn.dataset.nekiroAct;
      if (act === "toggle-contract") {
        mismatch = !mismatch;
        btn.textContent = mismatch ? "契约模式：v2.0 冲突" : "契约模式：v1.2 匹配";
        host.querySelector("[data-nver]").textContent = mismatch ? "schema v2.0 ✕" : "schema v1.2";
        runId += 1;
        invoke(runId);
      } else if (act === "invoke") {
        runId += 1;
        invoke(runId);
      }
    });

    // Run once gently on mount so the reader immediately sees a living trace
    setTimeout(() => {
      runId += 1;
      invoke(runId);
    }, 350);
  }

  /* ------------------------------------------------------------------------
     WIDGET 3: Horizontal Photo Strip Gallery + Frosted Lightbox
     ------------------------------------------------------------------------ */
  function ensureLightbox() {
    let box = document.getElementById("x-photo-lightbox");
    if (box) return box;
    box = document.createElement("div");
    box.id = "x-photo-lightbox";
    box.className = "xlightbox";
    box.hidden = true;
    box.innerHTML = `
      <button class="xlightbox-close" type="button" aria-label="关闭预览">×</button>
      <img src="" alt="">
      <div class="xlightbox-cap"></div>
    `;
    document.body.appendChild(box);
    const close = () => { box.hidden = true; };
    box.querySelector(".xlightbox-close").addEventListener("click", close);
    box.addEventListener("click", (e) => { if (e.target === box) close(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !box.hidden) close();
    });
    return box;
  }

  function openLightbox(src, caption) {
    const box = ensureLightbox();
    const img = box.querySelector("img");
    img.src = src;
    img.alt = caption || "";
    box.querySelector(".xlightbox-cap").textContent = caption || "";
    box.hidden = false;
  }

  function mountPhotoStrip(host) {
    const label = host.dataset.label || "GALLERY";
    const items = Array.from(host.querySelectorAll("figure"));
    if (!items.length) return;

    host.classList.add("photo-strip-wrap");
    const track = document.createElement("div");
    track.className = "photo-strip-track";
    items.forEach((fig) => {
      fig.classList.add("photo-strip-item");
      const img = fig.querySelector("img");
      const cap = fig.querySelector("figcaption");
      if (img) {
        img.addEventListener("click", () => {
          if (track.dataset.moved === "1") return;
          openLightbox(img.currentSrc || img.src, cap ? cap.textContent : img.alt);
        });
      }
      track.appendChild(fig);
    });

    const head = document.createElement("div");
    head.className = "photo-strip-head";
    head.innerHTML = `
      <span class="photo-strip-title"><span class="xwidget-dot"></span>${label}</span>
      <div class="photo-strip-controls">
        <span class="photo-strip-counter" data-ps-count>${items.length} 张 · 左右滑动</span>
        <button class="photo-strip-nav" type="button" data-ps-dir="-1" aria-label="向左滚动">←</button>
        <button class="photo-strip-nav" type="button" data-ps-dir="1" aria-label="向右滚动">→</button>
      </div>
    `;

    host.innerHTML = "";
    host.appendChild(head);
    host.appendChild(track);

    head.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ps-dir]");
      if (!btn) return;
      const dir = Number(btn.dataset.psDir) || 1;
      track.scrollBy({ left: dir * Math.max(260, track.clientWidth * 0.72), behavior: "smooth" });
    });

    let isDown = false;
    let startX = 0;
    let startLeft = 0;
    track.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      isDown = true;
      track.dataset.moved = "0";
      startX = e.pageX - track.offsetLeft;
      startLeft = track.scrollLeft;
      track.classList.add("is-dragging");
    });
    window.addEventListener("mouseup", () => {
      if (!isDown) return;
      isDown = false;
      track.classList.remove("is-dragging");
    });
    track.addEventListener("mousemove", (e) => {
      if (!isDown) return;
      const x = e.pageX - track.offsetLeft;
      const walk = x - startX;
      if (Math.abs(walk) > 6) track.dataset.moved = "1";
      track.scrollLeft = startLeft - walk;
    });
  }

  /* ------------------------------------------------------------------------
     WIDGET 4: 2026 Friends Interactive Matrix (35 GitHub Mutuals + 7 Friends)
     ------------------------------------------------------------------------ */
  const GITHUB_MUTUALS_2026 = [
    { label: "@Zwlin98", file: "Zwlin98.png", github: "Zwlin98" },
    { label: "@X1r0z", file: "X1r0z.jpg", github: "X1r0z" },
    { label: "@cdwcgt", file: "cdwcgt.jpg", github: "cdwcgt" },
    { label: "@CAICAIIs", file: "CAICAIIs.jpg", github: "CAICAIIs" },
    { label: "@Tskchu", file: "Tskchu.jpg", github: "Tskchu" },
    { label: "@Mrtroll486", file: "Mrtroll486.png", github: "Mrtroll486" },
    { label: "@sorastyx", file: "sorastyx.png", github: "sorastyx" },
    { label: "@bluedinosaur233", file: "bluedinosaur233.png", github: "bluedinosaur233" },
    { label: "@Cutelemon6", file: "Cutelemon6.jpg", github: "Cutelemon6" },
    { label: "@CyberLuckyCat", file: "CyberLuckyCat.jpg", github: "CyberLuckyCat" },
    { label: "@lfegg", file: "lfegg.jpg", github: "lfegg" },
    { label: "@lvdousha26", file: "lvdousha26.jpg", github: "lvdousha26" },
    { label: "@aaa7654321", file: "aaa7654321.jpg", github: "aaa7654321" },
    { label: "@CarolDestiny", file: "CarolDestiny.jpg", github: "CarolDestiny" },
    { label: "@violet-miku", file: "violet-miku.png", github: "violet-miku" },
    { label: "@bfsdfsalexg", file: "bfsdfsalexg.png", github: "bfsdfsalexg" },
    { label: "@Kisechan", file: "Kisechan.png", github: "Kisechan" },
    { label: "@shannonkwan86", file: "shannonkwan86.jpg", github: "shannonkwan86" },
    { label: "@Saramanda9988", file: "Saramanda9988.jpg", github: "Saramanda9988" },
    { label: "@SXP-Simon", file: "SXP-Simon.jpg", github: "SXP-Simon" },
    { label: "@HasonoCell", file: "HasonoCell.jpg", github: "HasonoCell" },
    { label: "@Rinai-R", file: "Rinai-R.png", github: "Rinai-R" },
    { label: "@Eleven-Mouse", file: "Eleven-Mouse.jpg", github: "Eleven-Mouse" },
    { label: "@Xiaoc7r", file: "Xiaoc7r.jpg", github: "Xiaoc7r" },
    { label: "@XiaoFeiASK", file: "XiaoFeiASK.jpg", github: "XiaoFeiASK" },
    { label: "@ALing-LingXi", file: "ALing-LingXi.jpg", github: "ALing-LingXi" },
    { label: "@MaoMengww", file: "MaoMengww.jpg", github: "MaoMengww" },
    { label: "@AriaLEntropy", file: "AriaLEntropy.jpg", github: "AriaLEntropy" },
    { label: "@dodjdnh", file: "dodjdnh.png", github: "dodjdnh" },
    { label: "@Modo-me", file: "Modo-me.jpg", github: "Modo-me" },
    { label: "@davingm", file: "davingm.png", github: "davingm" },
    { label: "@Vanillaxi", file: "Vanillaxi.jpg", github: "Vanillaxi" },
    { label: "@222twotwotwo", file: "222twotwotwo.png", github: "222twotwotwo" },
    { label: "@NeverENG", file: "NeverENG.jpg", github: "NeverENG" },
    { label: "@Huayueyiqi", file: "Huayueyiqi.jpg", github: "Huayueyiqi" }
  ];

  const QQ_FRIENDS_2026 = [
    { label: "奈落クロネコ", file: "friend-1.jpg", github: null },
    { label: "牧之原柒夏", file: "friend-2.jpg", github: null },
    { label: "hanapillow", file: "friend-3.jpg", github: null },
    { label: "M4rg4tr01d", file: "friend-4.jpg", github: null },
    { label: "Ninesey", file: "friend-5.jpg", github: null },
    { label: "Kara", file: "friend-6.jpg", github: null },
    { label: "花火", file: "friend-7.jpg", github: null }
  ];

  function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }

  function mountGithubMutuals2026(host) {
    const base = "assets/uploads/to-my-2026/avatars/";
    let ghList = GITHUB_MUTUALS_2026.slice();
    let qqList = QQ_FRIENDS_2026.slice();

    const tileHtml = (item) => {
      if (item.github) {
        return `
          <a class="mutual-tile" href="https://github.com/${item.github}" target="_blank" rel="noopener noreferrer" data-mutual="${item.label}" data-gh="${item.github}" title="访问 ${item.label} 的 GitHub 主页">
            <span class="mutual-av"><img src="${base}${item.file}" alt="${item.label}" loading="lazy" decoding="async"></span>
            <span class="mutual-uid">${item.label}</span>
          </a>
        `;
      }
      return `
        <div class="mutual-tile is-friend" data-mutual="${item.label}" title="${item.label}">
          <span class="mutual-av"><img src="${base}${item.file}" alt="${item.label}" loading="lazy" decoding="async"></span>
          <span class="mutual-uid">${item.label}</span>
        </div>
      `;
    };

    function renderBoard() {
      const row1 = ghList.slice(0, 9).map(tileHtml).join("");
      const left = ghList.slice(9, 15).map(tileHtml).join("");
      const right = ghList.slice(15, 21).map(tileHtml).join("");
      const row5 = ghList.slice(21, 30).map(tileHtml).join("");
      const row6 = ghList.slice(30, 35).map(tileHtml).join("");
      const rowQq = qqList.map(tileHtml).join("");
      const mobileGh = ghList.map(tileHtml).join("");
      const mobileQq = qqList.map(tileHtml).join("");

      host.querySelector("[data-m-board]").innerHTML = `
        <div class="mutuals-row">${row1}</div>
        <div class="mutuals-mid">
          <div class="mutuals-side">${left}</div>
          <div class="mutuals-center">
            <div class="mutuals-kicker">2026 · GRATITUDE</div>
            <div class="mutuals-me-ring"><img src="${base}XnLemon.jpg" alt="@XnLemon"></div>
            <a class="mutuals-me-id" href="https://github.com/XnLemon" target="_blank" rel="noopener noreferrer">@XnLemon</a>
            <div class="mutuals-title">Thank you.</div>
            <div class="mutuals-sub">感谢这一年相遇与同行的 42 位朋友</div>
          </div>
          <div class="mutuals-side">${right}</div>
        </div>
        <div class="mutuals-row">${row5}</div>
        <div class="mutuals-row">${row6}</div>
        <div class="mutuals-divider" aria-hidden="true"></div>
        <div class="mutuals-row">${rowQq}</div>
        <div class="mutuals-mobile-grid">${mobileGh}</div>
        <div class="mutuals-mobile-divider" aria-hidden="true"></div>
        <div class="mutuals-mobile-grid">${mobileQq}</div>
      `;
    }

    host.className = "xwidget";
    host.innerHTML = `
      <div class="xwidget-head">
        <span class="xwidget-title"><span class="xwidget-dot"></span>2026 · 42 FRIENDS</span>
        <div class="xwidget-controls">
          <button class="xwidget-btn" type="button" data-m-act="shuffle">↻ 洗牌</button>
          <button class="xwidget-btn" type="button" data-m-act="reset">复原</button>
        </div>
      </div>
      <div class="mutuals-board" data-m-board></div>
      <div class="xwidget-caption" data-m-log>悬停查看完整名字，点击 GitHub 好友头像即可前往主页。</div>
    `;

    renderBoard();

    const logEl = host.querySelector("[data-m-log]");
    const defaultLog = "悬停查看完整名字，点击 GitHub 好友头像即可前往主页。";

    host.addEventListener("mouseover", (e) => {
      const tile = e.target.closest("[data-mutual]");
      if (tile) {
        if (tile.dataset.gh) {
          logEl.textContent = `${tile.dataset.mutual} · github.com/${tile.dataset.gh} ↗`;
        } else {
          logEl.textContent = `${tile.dataset.mutual} · 2026 的好朋友`;
        }
      }
    });

    host.addEventListener("mouseleave", () => {
      logEl.textContent = defaultLog;
    });

    host.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-m-act]");
      if (!btn) return;
      if (btn.dataset.mAct === "shuffle") {
        shuffleInPlace(ghList);
        shuffleInPlace(qqList);
        renderBoard();
        logEl.textContent = "已重新洗牌排布 42 位朋友。";
      } else if (btn.dataset.mAct === "reset") {
        ghList = GITHUB_MUTUALS_2026.slice();
        qqList = QQ_FRIENDS_2026.slice();
        renderBoard();
        logEl.textContent = defaultLog;
      }
    });
  }

  const REGISTRY = {
    "cordis-lifo": mountCordisLifo,
    "nekiro-rpc": mountNekiroRpc,
    "photo-strip": mountPhotoStrip,
    "github-mutuals-2026": mountGithubMutuals2026
  };

  function mountAll(root) {
    if (!root) return;
    root.querySelectorAll("[data-widget]").forEach((el) => {
      const name = el.dataset.widget;
      if (REGISTRY[name] && !el.dataset.mounted) {
        el.dataset.mounted = "1";
        REGISTRY[name](el);
      }
    });
    root.querySelectorAll(".photo-single img").forEach((img) => {
      if (img.dataset.lbBound) return;
      img.dataset.lbBound = "1";
      img.addEventListener("click", () => {
        const cap = img.closest("figure")?.querySelector("figcaption")?.textContent || img.alt;
        openLightbox(img.currentSrc || img.src, cap);
      });
    });
  }

  window.BlogWidgets = { mountAll, REGISTRY };
})();
