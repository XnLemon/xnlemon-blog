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

  const REGISTRY = {
    "cordis-lifo": mountCordisLifo,
    "nekiro-rpc": mountNekiroRpc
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
  }

  window.BlogWidgets = { mountAll, REGISTRY };
})();
