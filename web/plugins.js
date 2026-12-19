/* ================== 插件系统：安装 / 管理 / 渲染 ================== */

const PL = { list: [], dir: "", loaded: false, style: false };

/* ---------- 样式（只注入一次） ---------- */
function plStyle() {
  if (PL.style) return;
  PL.style = true;
  const st = document.createElement("style");
  st.id = "plugin-style";
  st.textContent = `
.pl-item{display:flex;gap:14px;align-items:flex-start;padding:14px 0;border-bottom:1px solid var(--line,rgba(255,255,255,.08))}
.pl-item:last-child{border-bottom:0}
.pl-ico{width:42px;height:42px;flex:0 0 42px;display:flex;align-items:center;justify-content:center;font-size:21px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08)}
.pl-main{flex:1;min-width:0}
.pl-title{font-weight:600;font-size:.92rem;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.pl-id{font-weight:400;color:#8a93a6;font-size:.72rem;font-family:var(--mono,monospace)}
.pl-desc{margin-top:3px;color:#98a2b6;font-size:.78rem;line-height:1.55}
.pl-err{margin-top:6px;color:#ff9aa8;font-size:.75rem;word-break:break-all}
.pl-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.pl-plugin-host{height:calc(100vh - 178px);min-height:420px}
.pl-plugin-frame{width:100%;height:100%;border:0;border-radius:14px;background:rgba(0,0,0,.16);display:block}
.pl-empty{padding:26px 0;text-align:center;color:#8a93a6;font-size:.85rem;line-height:2}
.pl-doc pre{margin:8px 0 0;padding:12px 14px;border-radius:12px;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.08);overflow:auto;font-family:var(--mono,monospace);font-size:.72rem;line-height:1.7;color:#c9d2e3}
.pl-doc code{background:rgba(255,255,255,.08);padding:1px 5px;border-radius:5px;font-family:var(--mono,monospace);font-size:.74rem}
`;
  document.head.appendChild(st);
}

/* ---------- 启动 ---------- */
function pluginBoot() {
  plStyle();
  plRefresh();
}

async function plRefresh() {
  try {
    const r = await api("/api/plugins");
    PL.list = r.plugins || [];
    PL.dir = r.dir || "";
    PL.loaded = true;
  } catch (e) {
    PL.list = [];
    PL.loaded = true;
  }
  plSyncNav();
  if (App.view === "plugins" && window.renderPluginsView) renderPluginsView($("#view"));
}

/* 把已启用、有页面、nav 不为 false 的插件挂到侧边栏 */
function plSyncNav() {
  for (let i = VIEWS.length - 1; i >= 0; i--) if (VIEWS[i].plugin) VIEWS.splice(i, 1);
  PL.list.forEach((p) => {
    if (!p.enabled || !p.hasUi || !p.nav) return;
    VIEWS.push({
      id: "plugin:" + p.id,
      name: p.name || p.id,
      icon: "plugin",
      plugin: true,
      title: p.name || p.id,
      sub: p.description || ("插件 · " + p.id),
    });
  });
  renderNav();
  if (String(App.view || "").startsWith("plugin:") && !VIEWS.some((v) => v.id === App.view)) {
    go("plugins");
  }
}

/* ---------- 插件自己的页面 ---------- */
function renderPluginView(pid, box) {
  const p = PL.list.find((x) => x.id === pid);
  if (!p) {
    box.innerHTML = '<div class="pl-empty">这个插件已经不存在了<br>' +
      '<button class="btn sm" id="plBack">回到插件列表</button></div>';
    const b = $("#plBack");
    if (b) b.onclick = () => go("plugins");
    return;
  }
  if (!p.enabled) {
    box.innerHTML = '<div class="pl-empty">「' + esc(p.name) + '」当前已停用<br>' +
      '<button class="btn sm" id="plBack">回到插件列表</button></div>';
    const b = $("#plBack");
    if (b) b.onclick = () => go("plugins");
    return;
  }
  const src = "/plugin/" + encodeURIComponent(p.id) + "/" + (p.ui || "ui.html");
  box.innerHTML = '<div class="pl-plugin-host"><iframe class="pl-plugin-frame" src="' +
    esc(src) + '" title="' + esc(p.name) + '"></iframe></div>';
}

/* ---------- 插件管理页 ---------- */
function renderPluginsView(box) {
  const list = PL.list || [];
  const rows = list.length
    ? list.map(plRow).join("")
    : '<div class="pl-empty">还没有安装插件<br>点上面的「安装插件」选一个 .zip，或先装内置示例看看效果</div>';

  box.innerHTML =
    '<div class="card">' +
      '<div class="row wrap" style="gap:8px;align-items:center">' +
        '<div class="spacer"></div>' +
        '<button class="btn primary" id="plInstall">安装插件（.zip）</button>' +
        '<button class="btn" id="plSample">安装示例插件</button>' +
        '<button class="btn ghost" id="plReload">重新加载</button>' +
        '<button class="btn ghost" id="plOpenDir">打开插件目录</button>' +
      '</div>' +
      '<div class="hint" style="margin-top:10px">插件装在 <b>data\\plugins</b> 下，每个子文件夹是一个插件；' +
        '打包成一个 .zip（里面放 <code>plugin.json</code>）就能装进来。卸载只删插件目录，不影响其他数据。</div>' +
      '<div class="hint">不想写代码？去积木页点「🧩 插件」，填标题/输入框/按钮、把积木接在按钮帽子下面，保存并安装就会出现在侧边栏。</div>' +
      '<div style="margin-top:6px">' + rows + '</div>' +
    '</div>' +
    '<div class="card pl-doc">' +
      '<h4 class="card-title">怎么写一个插件</h4>' +
      '<div class="hint">最小插件只有两个文件：<code>plugin.json</code>（清单）和可选的 <code>plugin.py</code>（后端）、' +
        '<code>ui.html</code>（前端页面）。把这两个 / 三个文件压到 zip 根目录，直接在上面安装。</div>' +
      '<pre>' + esc([
        '{',
        '  "id": "my-tool",',
        '  "name": "我的工具",',
        '  "version": "1.0.0",',
        '  "description": "一句话说明",',
        '  "author": "你的名字",',
        '  "main": "plugin.py",',
        '  "ui": "ui.html",',
        '  "nav": true',
        '}',
      ].join("\n")) + '</pre>' +
      '<pre>' + esc([
        '# plugin.py',
        'def register(api):',
        '    api.route("GET", "/ping", lambda p: {"ok": True, "pong": p.get("t", "")})',
        '    # 页面里请求 /api/plugin/my-tool/ping?t=hi 即可',
        '',
      ].join("\n")) + '</pre>' +
      '<div class="hint" style="margin-top:8px">前端页面里用 <code>fetch("/api/plugin/&lt;id&gt;/...")</code> 调后端；' +
        '同源，直接就能请求。插件端可以调用 <code>api.data_dir()</code> 拿到自己的可写目录，' +
        '<code>api.log()</code> 往控制台打日志。</div>' +
      '<div class="hint" style="margin-top:6px;color:#ffb27a">⚠ 插件是本地 Python 代码，装之前请确认来源可信——它和主程序拥有同等权限。</div>' +
    '</div>';

  const inst = $("#plInstall");
  if (inst) inst.onclick = plPickZip;
  const sample = $("#plSample");
  if (sample) sample.onclick = plInstallSample;
  const reload = $("#plReload");
  if (reload) reload.onclick = plReloadAll;
  const openDir = $("#plOpenDir");
  if (openDir) openDir.onclick = () => {
    if (PL.dir) api("/api/open", { method: "POST", body: { path: PL.dir } }).catch(() => {});
  };

  $$("[data-pl-toggle]", box).forEach((el) => {
    el.onclick = async () => {
      const on = !el.classList.contains("on");
      el.classList.toggle("on", on);
      try {
        const r = await api("/api/plugins/enable", { method: "POST", body: { id: el.dataset.plToggle, on } });
        if (r.error) toast("插件加载出错：" + r.error, "err");
        await plRefresh();
      } catch (e) {
        el.classList.toggle("on", !on);
        toast("切换失败：" + e.message, "err");
      }
    };
  });

  $$("[data-pl-dir]", box).forEach((el) => {
    el.onclick = () => {
      const p = PL.list.find((x) => x.id === el.dataset.plDir);
      if (p) api("/api/open", { method: "POST", body: { path: p.dir } }).catch(() => {});
    };
  });

  $$("[data-pl-del]", box).forEach((el) => {
    el.onclick = async () => {
      const p = PL.list.find((x) => x.id === el.dataset.plDel);
      if (!p) return;
      if (!confirm("卸载「" + p.name + "」？只删除插件自己的文件夹，其他数据不受影响。")) return;
      try {
        await api("/api/plugins/remove", { method: "POST", body: { id: p.id } });
        toast("已卸载「" + p.name + "」", "ok");
        await plRefresh();
        if (App.view === "plugin:" + p.id) go("plugins");
      } catch (e) {
        toast("卸载失败：" + e.message, "err");
      }
    };
  });
}

function plRow(p) {
  const tags = [];
  if (p.hasMain) tags.push('<span class="chip">后端</span>');
  if (p.hasUi) tags.push('<span class="chip">页面</span>');
  if (p.hasBlocks) tags.push('<span class="chip">积木</span>');
  if (p.broken) tags.push('<span class="chip" style="color:#ff9aa8">损坏</span>');
  if (!p.enabled) tags.push('<span class="chip">已停用</span>');
  return '<div class="pl-item" data-pid="' + esc(p.id) + '">' +
    '<div class="pl-ico">' + esc(p.icon || "🧩") + '</div>' +
    '<div class="pl-main">' +
      '<div class="pl-title">' + esc(p.name) +
        '<span class="pl-id">' + esc(p.id) + " · v" + esc(p.version) + '</span></div>' +
      '<div class="pl-desc">' + esc(p.description || "（没有写说明）") +
        (p.author ? " · " + esc(p.author) : "") + '</div>' +
      (p.error ? '<div class="pl-err">加载出错：' + esc(p.error) + '</div>' : "") +
      (tags.length ? '<div class="row" style="gap:6px;margin-top:8px">' + tags.join("") + '</div>' : "") +
    '</div>' +
    '<div class="pl-actions">' +
      '<div class="switch' + (p.enabled ? " on" : "") + '" data-pl-toggle="' + esc(p.id) + '" title="启用 / 停用"></div>' +
      '<button class="btn sm ghost" data-pl-dir="' + esc(p.id) + '">目录</button>' +
      '<button class="btn sm danger" data-pl-del="' + esc(p.id) + '">卸载</button>' +
    '</div>' +
  '</div>';
}

/* ---------- 安装 / 重载 ---------- */
function plPickZip() {
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = ".zip";
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    if (f.size > 50 * 1024 * 1024) {
      toast("插件包不能超过 50 MB", "err");
      return;
    }
    toast("正在安装 " + f.name + " …");
    try {
      const r = await fetch("/api/plugins/install", {
        method: "POST",
        headers: { "Content-Type": "application/zip", "X-Filename": encodeURIComponent(f.name) },
        body: f,
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || ("安装失败 HTTP " + r.status));
      toast("已安装「" + j.name + "」", "ok");
      if (j.error) toast("后端加载出错：" + j.error, "err");
      await plRefresh();
    } catch (e) {
      toast("安装失败：" + e.message, "err");
    }
  };
  inp.click();
}

async function plInstallSample() {
  try {
    const r = await api("/api/plugins/sample", { method: "POST", body: {} });
    toast("示例插件已安装，侧边栏多了「问候示例」", "ok");
    if (r.error) toast("后端加载出错：" + r.error, "err");
    await plRefresh();
  } catch (e) {
    toast("安装示例失败：" + e.message, "err");
  }
}

async function plReloadAll() {
  try {
    const r = await api("/api/plugins/reload", { method: "POST", body: {} });
    const bad = Object.keys(r.errors || {}).length;
    toast(bad ? ("已加载 " + r.loaded + " 个，失败 " + bad + " 个") : ("已重新加载 " + r.loaded + " 个插件"),
      bad ? "err" : "ok");
    await plRefresh();
  } catch (e) {
    toast("重载失败：" + e.message, "err");
  }
}
