/* ================== 个性化：指针 / 点击特效 / 桌宠 / 视频背景 / 键盘模式 / 连点器 ================== */

/* ---------------- 自定义鼠标指针 ---------------- */
function applyCursor() {
  const p = App.ui.cursor;
  let style = document.getElementById("cursor-style");
  if (!style) { style = document.createElement("style"); style.id = "cursor-style"; document.head.appendChild(style); }
  if (!p) { style.textContent = ""; document.documentElement.classList.remove("custom-cursor"); return; }
  const url = "/api/media?path=" + enc(p);
  document.documentElement.classList.add("custom-cursor");
  style.textContent = "html.custom-cursor,html.custom-cursor body,html.custom-cursor button,html.custom-cursor a," +
    "html.custom-cursor .nav-item,html.custom-cursor .cal-cell,html.custom-cursor .tier-item," +
    "html.custom-cursor .tab,html.custom-cursor select{cursor:url('" + url + "') 6 4, auto !important;}";
}

/* ---------------- 头像 ---------------- */
function applyAvatar() {
  const el = document.getElementById("brandLogo");
  if (!el) return;
  const p = App.ui.avatar;
  if (!el.dataset.bound) {
    el.dataset.bound = "1";
    el.addEventListener("click", async () => {
      const path = await picker({ mode: "file", filter: "image", title: "选一张头像（支持 GIF 动图）",
        start: App.paths.lastImgDir || App.env.home });
      if (!path) return;
      try {
        const r = await api("/api/assets/import", { method: "POST", body: { path: path, kind: "avatar" } });
        App.ui.avatar = r.path;
        applyAvatar();
        await saveUI({ avatar: r.path });
        toast("头像已更换", "ok");
      } catch (e) { toast("换头像失败：" + e.message, "err"); }
    });
  }
  el.innerHTML = p ? '<img src="/api/media?path=' + enc(p) + '&t=' + Date.now() + '" alt="">' : "◈";
  el.classList.toggle("has-img", !!p);
}

/* ---------------- 自定义界面字体 ---------------- */
function applyFont() {
  let st = document.getElementById("font-style");
  if (!st) { st = document.createElement("style"); st.id = "font-style"; document.head.appendChild(st); }
  const path = App.ui.fontPath;
  const w = App.ui.fontWeight || 400;
  document.documentElement.style.setProperty("--fw", w);
  if (!path) {
    st.textContent = "";
    document.documentElement.dataset.font = "0";
    document.documentElement.style.removeProperty("--font");
    return;
  }
  st.textContent = '@font-face{font-family:"DKFont";src:url("/api/media?path=' + enc(path) + '");font-display:swap;}';
  document.documentElement.dataset.font = "1";
  document.documentElement.style.setProperty("--font", '"DKFont","Microsoft YaHei UI",system-ui,sans-serif');
}

/* ---------------- 点击特效 ---------------- */
const FX = { parts: [], raf: 0, img: null, imgSrc: "" };

function fxCanvas() {
  let cv = document.getElementById("fxCanvas");
  if (!cv) {
    cv = document.createElement("canvas");
    cv.id = "fxCanvas";
    document.body.appendChild(cv);
    const fit = () => { cv.width = innerWidth; cv.height = innerHeight; };
    fit();
    addEventListener("resize", fit);
  }
  return cv;
}

function fxSpawn(x, y) {
  const kind = App.ui.clickFx || "off";
  if (kind === "off") return;
  const cv = fxCanvas();
  const c = cv.getContext("2d");
  if (kind === "ripple") {
    FX.parts.push({ type: "ripple", x: x, y: y, r: 4, life: 1 });
  } else if (kind === "heart") {
    for (let i = 0; i < 6; i++) {
      FX.parts.push({ type: "heart", x: x, y: y, vx: (Math.random() - 0.5) * 2.4, vy: -1.6 - Math.random() * 1.6, life: 1, size: 8 + Math.random() * 8, hue: 330 + Math.random() * 30 });
    }
  } else if (kind === "custom" && App.ui.clickFxImg) {
    if (!FX.img || FX.imgSrc !== App.ui.clickFxImg) {
      FX.imgSrc = App.ui.clickFxImg;
      FX.img = new Image();
      FX.img.src = "/api/media?path=" + enc(App.ui.clickFxImg);
    }
    for (let i = 0; i < 5; i++) {
      FX.parts.push({ type: "img", x: x, y: y, vx: (Math.random() - 0.5) * 3, vy: -1 - Math.random() * 2, life: 1, size: 14 + Math.random() * 14, rot: Math.random() * 6 });
    }
  } else {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 3.2;
      FX.parts.push({ type: "spark", x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, size: 2 + Math.random() * 3, hue: 190 + Math.random() * 120 });
    }
  }
  if (!FX.raf) FX.raf = requestAnimationFrame(fxLoop);
}

function fxLoop() {
  const cv = fxCanvas();
  const c = cv.getContext("2d");
  c.clearRect(0, 0, cv.width, cv.height);
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#7c8cff";
  FX.parts = FX.parts.filter((p) => p.life > 0);
  FX.parts.forEach((p) => {
    p.life -= p.type === "ripple" ? 0.04 : 0.022;
    if (p.type === "ripple") {
      p.r += 3.2;
      c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.strokeStyle = "rgba(255,255,255," + Math.max(0, p.life) * 0.55 + ")";
      c.lineWidth = 2.5; c.stroke();
    } else if (p.type === "heart") {
      p.x += p.vx; p.y += p.vy; p.vy += 0.02;
      c.save(); c.translate(p.x, p.y); c.globalAlpha = Math.max(0, p.life);
      c.fillStyle = "hsl(" + p.hue + ",85%,68%)";
      const s = p.size;
      c.beginPath();
      c.moveTo(0, s * 0.3);
      c.bezierCurveTo(s * 0.6, -s * 0.3, s, s * 0.5, 0, s);
      c.bezierCurveTo(-s, s * 0.5, -s * 0.6, -s * 0.3, 0, s * 0.3);
      c.fill(); c.restore();
    } else if (p.type === "img") {
      p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.rot += 0.05;
      if (FX.img && FX.img.complete) {
        c.save(); c.globalAlpha = Math.max(0, p.life);
        c.translate(p.x, p.y); c.rotate(p.rot);
        c.drawImage(FX.img, -p.size / 2, -p.size / 2, p.size, p.size);
        c.restore();
      }
    } else {
      p.x += p.vx; p.y += p.vy; p.vy += 0.06; p.vx *= 0.985;
      c.globalAlpha = Math.max(0, p.life);
      c.fillStyle = "hsl(" + p.hue + ",90%,70%)";
      c.beginPath(); c.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
    }
  });
  if (FX.parts.length) FX.raf = requestAnimationFrame(fxLoop);
  else { FX.raf = 0; c.clearRect(0, 0, cv.width, cv.height); }
}

/* ---------------- 桌宠 ---------------- */
function applyPet() {
  const on = !!App.ui.petOn && !!App.ui.pet;
  let el = document.getElementById("pet");
  if (!on) { if (el) el.remove(); return; }
  if (el) el.remove();
  el = document.createElement("div");
  el.id = "pet";
  const src = "/api/media?path=" + enc(App.ui.pet);
  const isVideo = /\.(mp4|webm)$/i.test(App.ui.pet);
  el.innerHTML = (isVideo
    ? '<video src="' + src + '" autoplay muted loop playsinline></video>'
    : '<img src="' + src + '" alt="">') + '<div class="bubble"></div>';
  document.body.appendChild(el);

  const pos = JSON.parse(localStorage.getItem("dailykit.pet") || "null") || { x: innerWidth - 170, y: innerHeight - 190 };
  el.style.left = pos.x + "px"; el.style.top = pos.y + "px"; el.style.right = "auto"; el.style.bottom = "auto";

  let drag = null, moved = false;
  el.addEventListener("pointerdown", (e) => {
    drag = { dx: e.clientX - el.offsetLeft, dy: e.clientY - el.offsetTop };
    moved = false;
    el.style.transition = "";
    clearTimeout(el._wt);
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    moved = true;
    const x = Math.max(0, Math.min(innerWidth - 60, e.clientX - drag.dx));
    const y = Math.max(0, Math.min(innerHeight - 60, e.clientY - drag.dy));
    el.style.left = x + "px"; el.style.top = y + "px";
  });
  el.addEventListener("pointerup", () => {
    if (drag && moved) localStorage.setItem("dailykit.pet", JSON.stringify({ x: el.offsetLeft, y: el.offsetTop }));
    drag = null;
    petWander(el);
  });
  el.addEventListener("click", () => {
    if (moved) return;
    el.classList.remove("bounce");
    void el.offsetWidth;
    el.classList.add("bounce");
    for (let i = 0; i < 3; i++) {
      const h = document.createElement("span");
      h.className = "pet-heart";
      h.textContent = ["💗", "✨", "💛"][i % 3];
      h.style.left = (30 + Math.random() * 40) + "%";
      h.style.animationDelay = (i * 0.12) + "s";
      el.appendChild(h);
      setTimeout(() => h.remove(), 1500);
    }
    const bubble = el.querySelector(".bubble");
    const lines = ["在呢在呢～", "今天也要加油！", "记得喝水 🥤", "要不要看看日历？", "别熬太晚哦", "我一直在旁边陪着你"];
    bubble.textContent = lines[Math.floor(Math.random() * lines.length)];
    bubble.classList.add("on");
    clearTimeout(el._bt);
    el._bt = setTimeout(() => bubble.classList.remove("on"), 1800);
    petWiggle(el);
  });
  petWander(el);
  petIdleLoop(el);
}

/* 桌宠随机走动 */
function petWander(el) {
  clearTimeout(el._wt);
  el._wt = setTimeout(() => {
    if (!document.body.contains(el)) return;
    const w = el.offsetWidth || 120;
    const h = el.offsetHeight || 120;
    const x = Math.max(4, Math.random() * (window.innerWidth - w - 12));
    const y = Math.max(4, Math.random() * (window.innerHeight - h - 12));
    el.style.transition = "left 2.4s cubic-bezier(.45,.05,.55,.95), top 2.4s cubic-bezier(.45,.05,.55,.95)";
    el.style.left = Math.round(x) + "px";
    el.style.top = Math.round(y) + "px";
    setTimeout(() => { if (document.body.contains(el)) el.style.transition = ""; }, 2500);
    try { localStorage.setItem("dailykit.pet", JSON.stringify({ x: Math.round(x), y: Math.round(y) })); } catch (e) {}
    petWander(el);
  }, 7000 + Math.random() * 9000);
}

/* 桌宠随机小动作 */
function petWiggle(el) {
  el.classList.remove("wiggle");
  void el.offsetWidth;
  el.classList.add("wiggle");
  setTimeout(() => el.classList.remove("wiggle"), 900);
}

function petIdleLoop(el) {
  setInterval(() => {
    if (!document.body.contains(el)) return;
    if (Math.random() < 0.55) petWiggle(el);
    else {
      const b = el.querySelector(".bubble");
      if (b && Math.random() < 0.5) {
        b.textContent = ["嗯？", "在发呆…", "有点困", "嘿嘿", "看什么呢"][Math.floor(Math.random() * 5)];
        b.classList.add("on");
        clearTimeout(el._bt);
        el._bt = setTimeout(() => b.classList.remove("on"), 1600);
      }
    }
  }, 12000 + Math.random() * 8000);
}

/* ---------------- 视频背景 ---------------- */
function applyBgVideo() {
  let v = document.getElementById("bgVideo");
  const p = App.ui.bgVideo;
  if (!p) { if (v) v.remove(); document.documentElement.dataset.bgvideo = "0"; return; }
  document.documentElement.dataset.bgvideo = "1";
  if (!v) {
    v = document.createElement("video");
    v.id = "bgVideo";
    v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true;
    v.style.cssText = "position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;pointer-events:none;opacity:var(--wallpaper-dim,.55)";
    document.body.insertBefore(v, document.body.firstChild);
  }
  if (v.dataset.src !== p) {
    v.dataset.src = p;
    v.src = "/api/media?path=" + enc(p);
    v.play().catch(() => {});
  }
}

/* ---------------- 键盘模式 ---------------- */
const SHORTCUTS = [
  ["Ctrl + 1 … 7", "切换到对应页面"],
  ["?", "打开 / 关闭这张快捷键表"],
  ["空格", "视频播放 / 暂停（视频工坊）"],
  ["M", "把当前播放位置设为切点"],
  ["Ctrl + S", "保存当前字幕工程 / 便签"],
  ["Esc", "关闭弹窗 / 收起面板"],
  ["F5", "刷新界面"],
];

function openShortcuts() {
  const rows = SHORTCUTS.map((s) => "<tr><td><kbd>" + s[0] + "</kbd></td><td>" + s[1] + "</td></tr>").join("");
  modal('<table class="kbd-table">' + rows + "</table>" +
    '<div class="hint" style="margin-top:14px">「全键盘模式」打开后，界面元素可以用 Tab 聚焦、回车触发，配色高亮更明显。</div>',
    { title: "快捷键" });
}

function applyKeyboard() {
  document.documentElement.classList.toggle("kbd-mode", !!App.ui.keyboard);
}

function initGlobalShortcuts() {
  document.addEventListener("keydown", (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if (e.key === "?" && !typing) { e.preventDefault(); openShortcuts(); return; }
    if (e.ctrlKey && e.key >= "1" && e.key <= "7" && !typing) {
      const idx = parseInt(e.key, 10) - 1;
      const vis = VIEWS.filter((v) => !v.hidden);
      if (vis[idx]) { e.preventDefault(); go(vis[idx].id); }
    }
    if (App.view === "paint" && !typing && e.ctrlKey) {
      const k = (e.key || "").toLowerCase();
      if (k === "z") { e.preventDefault(); e.shiftKey ? paintRedo() : paintUndo(); }
      if (k === "y") { e.preventDefault(); paintRedo(); }
    }
  });
  document.addEventListener("mousedown", (e) => {
    if (e.button === 0) fxSpawn(e.clientX, e.clientY);
  });
}

/* ---------------- 小工具：鼠标连点器 ---------------- */
const AUTO = { timer: null };

function renderToolsView(box) {
  box.innerHTML =
    '<div class="settings-grid">' +
      '<div class="card"><h4 class="card-title">🖱 鼠标连点器<span class="sub">在光标位置连点</span></h4>' +
        '<div class="row" style="gap:16px;align-items:flex-end;margin-bottom:14px">' +
          '<div class="field" style="margin:0;flex:1"><label>间隔（毫秒）</label><input type="number" id="acInterval" value="80" min="10" step="10"></div>' +
          '<div class="field" style="margin:0;width:120px"><label>按钮</label><select id="acButton"><option value="left">左键</option><option value="right">右键</option><option value="middle">中键</option></select></div>' +
          '<div class="field" style="margin:0;width:110px"><label>次数（0=无限）</label><input type="number" id="acCount" value="0" min="0"></div>' +
        '</div>' +
        '<div class="row"><div class="auto-big" id="acCount2">0</div><div class="spacer"></div>' +
          '<button class="btn primary" id="acStart">开始连点</button>' +
          '<button class="btn danger" id="acStop">停止</button></div>' +
        '<div class="hint" style="margin-top:12px"><span class="pulse" id="acPulse"></span><span id="acStatus">空闲中</span></div>' +
        '<div class="setting-line" style="margin-top:12px"><div class="lbl">停止快捷键<small>全局生效：连点过程中按一下就停</small></div>' +
          '<select id="acKey" style="width:96px">' +
            ["F6", "F7", "F8", "F9", "F10", "F11", "F12"].map((k) => '<option value="' + k + '">' + k + "</option>").join("") +
          '</select></div>' +
        '<div class="hint" id="acHotkeyHint" style="margin-top:8px">开始后 3 秒内把鼠标移动到目标位置；按快捷键或「停止」结束。</div>' +
      '</div>' +
      luckyCardHTML() +
      '<div class="card"><h4 class="card-title">⌨ 快捷键</h4>' +
        '<div class="hint">按 <kbd style="background:color-mix(in srgb,var(--text) 10%,transparent);border:1px solid var(--border);border-radius:6px;padding:2px 7px;font-family:var(--mono)">?</kbd> 随时查看全部快捷键。</div>' +
        '<button class="btn sm" style="margin-top:12px" id="showKeys">查看快捷键表</button>' +
        '<div class="hint" style="margin-top:16px">全键盘模式在「设置 → 个性化」里开关，打开后可以用 Tab 在控件之间跳转、回车触发。</div>' +
      '</div>' +
    '</div>';

  luckyBind();
  $("#showKeys").onclick = openShortcuts;
  const keySel = $("#acKey");
  if (keySel) keySel.onchange = async () => {
    try {
      const r = await api("/api/autoclick", { method: "POST", body: { action: "hotkey", key: keySel.value } });
      const h = $("#acHotkeyHint");
      if (h) h.textContent = r.ok ? ("已启用：" + keySel.value + " 随时停止连点（全局）") : (keySel.value + " 被其他程序占用了，换一个试试");
      toast(r.ok ? "快捷键改为 " + keySel.value : "注册失败，换个键试试", r.ok ? "ok" : "err");
    } catch (e) { toast(e.message, "err"); }
  };
  $("#acStart").onclick = async () => {
    const interval = parseInt($("#acInterval").value, 10) || 80;
    const count = parseInt($("#acCount").value, 10) || 0;
    const button = $("#acButton").value;
    toast("3 秒后开始连点，请把鼠标移到目标位置", "");
    await new Promise((r) => setTimeout(r, 3000));
    try {
      const r = await api("/api/autoclick", { method: "POST", body: { action: "start", interval, button, count } });
      if (!r.ok) return toast(r.error || "启动失败", "err");
      autoPoll();
    } catch (e) { toast("启动失败: " + e.message, "err"); }
  };
  $("#acStop").onclick = async () => {
    try { await api("/api/autoclick", { method: "POST", body: { action: "stop" } }); } catch (e) {}
    autoPoll();
  };
  autoPoll();
}

function autoPoll() {
  if (AUTO.timer) clearInterval(AUTO.timer);
  const tick = async () => {
    const el = $("#acStatus");
    if (!el) { clearInterval(AUTO.timer); AUTO.timer = null; return; }
    try {
      const s = await api("/api/autoclick");
      el.textContent = s.running ? "连点中 · 已点 " + s.done + " 次" + (s.elapsed ? " · " + s.elapsed + "s" : "") : "空闲中 · 共点过 " + (s.done || 0) + " 次";
      const p = $("#acPulse");
      if (p) p.classList.toggle("on", !!s.running);
      const n = $("#acCount2");
      if (n) n.textContent = s.done || 0;
      const hk = s.hotkey;
      const sel = $("#acKey");
      const hint = $("#acHotkeyHint");
      if (hk && sel && !sel.dataset.init) {
        sel.dataset.init = "1";
        sel.value = hk.key || "F8";
        if (hint) hint.textContent = (hk.ok ? "已启用：" + hk.key : hk.key + " 注册失败（被占用）") + " 随时停止连点（全局）";
      }
      if (!s.running && AUTO.timer) { clearInterval(AUTO.timer); AUTO.timer = null; }
    } catch (e) { clearInterval(AUTO.timer); AUTO.timer = null; }
  };
  tick();
  AUTO.timer = setInterval(tick, 600);
}

/* ---------------- 统一应用 ---------------- */
function applyPersonal() {
  applyFont();
  applyAvatar();
  applyCursor();
  applyPet();
  applyBgVideo();
  applyKeyboard();
}

/* ---------------- 设置页：个性化卡片 ---------------- */
function personalSettingsHTML() {
  const u = App.ui || {};
  const fxName = { off: "关闭", sparkle: "星尘", ripple: "波纹", heart: "爱心", custom: "自定义图片" }[u.clickFx || "off"] || "关闭";
  return '<div class="card"><h4 class="card-title">个性化</h4>' +
    '<div class="asset-row"><div class="asset-preview">🖱</div><div class="info"><b>鼠标指针</b><small>' +
      (u.cursor ? esc(baseName(u.cursor)) : "系统默认") + '</small></div>' +
      '<button class="btn sm" id="curPick">选择</button><button class="btn sm ghost" id="curClear">默认</button></div>' +
    '<div class="setting-line"><div class="lbl">点击特效<small>鼠标点到哪里，就在哪里绽放</small></div>' +
      '<select id="fxSel" style="width:140px">' +
        ["off", "sparkle", "ripple", "heart", "custom"].map((k) => '<option value="' + k + '"' + ((u.clickFx || "off") === k ? " selected" : "") + ">" +
          ({ off: "关闭", sparkle: "星尘", ripple: "波纹", heart: "爱心", custom: "自定义图片" })[k] + "</option>").join("") +
      '</select></div>' +
    '<div class="row" style="gap:8px;margin:4px 0 12px"><button class="btn sm" id="fxPick">上传特效图</button>' +
      '<span class="hint">' + (u.clickFxImg ? esc(baseName(u.clickFxImg)) : "未上传（选「自定义图片」时使用）") + '</span></div>' +
    '<div class="asset-row"><div class="asset-preview">🐾</div><div class="info"><b>桌宠</b><small>' +
      (u.pet ? esc(baseName(u.pet)) : "未设置（支持图片 / GIF / 短视频）") + '</small></div>' +
      '<div class="switch' + (u.petOn ? " on" : "") + '" id="petSw"></div>' +
      '<button class="btn sm" id="petPick">选择</button></div>' +
    '<div class="asset-row"><div class="asset-preview">🔤</div><div class="info"><b>界面字体</b><small>' +
      (u.fontPath ? esc(baseName(u.fontPath)) : "系统默认（支持 .ttf / .otf / .woff）") + '</small></div>' +
      '<button class="btn sm" id="fontPick">选择</button><button class="btn sm ghost" id="fontClear">默认</button></div>' +
    '<div class="setting-line"><div class="lbl">字重<small>300 细 · 400 常规 · 700 粗 · 900 极粗</small></div>' +
      '<input type="range" id="fontWeight" min="300" max="900" step="100" value="' + (u.fontWeight || 400) + '" style="width:126px">' +
      '<span class="chip" id="fontWeightVal" style="min-width:46px;justify-content:center">' + (u.fontWeight || 400) + '</span></div>' +
    '<div class="asset-row"><div class="asset-preview">🎞</div><div class="info"><b>背景视频</b><small>' +
      (u.bgVideo ? esc(baseName(u.bgVideo)) : "未设置（MP4 / WebM 循环播放）") + '</small></div>' +
      '<button class="btn sm" id="bgvPick">选择</button><button class="btn sm ghost" id="bgvClear">清除</button></div>' +
    '<div class="setting-line"><div class="lbl">全键盘模式<small>Tab 聚焦、回车触发，焦点更醒目</small></div>' +
      '<div class="switch' + (u.keyboard ? " on" : "") + '" id="kbdSw"></div></div>' +
    '<div class="row" style="margin-top:12px"><button class="btn sm" id="kbdHelp">查看快捷键表</button>' +
      '<div class="spacer"></div><span class="hint">按 ? 随时打开</span></div>' +
    '</div>';
}

async function importAsset(kind, opts) {
  const p = await picker(opts);
  if (!p) return null;
  try {
    const r = await api("/api/assets/import", { method: "POST", body: { kind: kind, path: p } });
    if (r.error) throw new Error(r.error);
    return r.path;
  } catch (e) {
    toast("导入失败：" + e.message, "err");
    return null;
  }
}

function refreshSettings() {
  if (App.view === "settings") renderSettings($("#view"));
}

function bindPersonalSettings(root) {
  const q = (s) => root.querySelector(s);
  const curPick = q("#curPick");
  if (curPick) curPick.onclick = async () => {
    const p = await importAsset("cursor", { mode: "file", start: App.env.home, title: "选择指针文件（.cur / .ani / .png）" });
    if (!p) return;
    await saveUI({ cursor: p });
    toast("指针已替换", "ok");
    refreshSettings();
  };
  const curClear = q("#curClear");
  if (curClear) curClear.onclick = async () => { await saveUI({ cursor: "" }); toast("已恢复系统指针", "ok"); refreshSettings(); };

  const fx = q("#fxSel");
  if (fx) fx.onchange = async () => {
    await saveUI({ clickFx: fx.value });
    if (fx.value === "custom" && !App.ui.clickFxImg) {
      const p = await importAsset("fx", { mode: "file", filter: "image", start: App.env.home, title: "选择点击特效图片" });
      if (p) await saveUI({ clickFxImg: p });
    }
    refreshSettings();
  };
  const fxPick = q("#fxPick");
  if (fxPick) fxPick.onclick = async () => {
    const p = await importAsset("fx", { mode: "file", filter: "image", start: App.env.home, title: "选择点击特效图片" });
    if (!p) return;
    await saveUI({ clickFxImg: p, clickFx: "custom" });
    toast("特效图已设置", "ok");
    refreshSettings();
  };

  const petSw = q("#petSw");
  if (petSw) petSw.onclick = async () => {
    if (!App.ui.pet) { toast("先选一个桌宠图片吧", "err"); return; }
    await saveUI({ petOn: !App.ui.petOn });
    petSw.classList.toggle("on", !!App.ui.petOn);
  };
  const petPick = q("#petPick");
  if (petPick) petPick.onclick = async () => {
    const p = await importAsset("pet", { mode: "file", filter: "image", start: App.env.home, title: "选择桌宠图片 / GIF" });
    if (!p) return;
    await saveUI({ pet: p, petOn: true });
    toast("桌宠上线！", "ok");
    refreshSettings();
  };

  const fontPick = q("#fontPick");
  if (fontPick) fontPick.onclick = async () => {
    const p = await importAsset("font", { mode: "file", filter: "font", start: "C:\\Windows\\Fonts", title: "选择字体文件" });
    if (!p) return;
    await saveUI({ fontPath: p });
    toast("界面字体已替换", "ok");
    refreshSettings();
  };
  const fontClear = q("#fontClear");
  if (fontClear) fontClear.onclick = async () => { await saveUI({ fontPath: "" }); refreshSettings(); };
  const fw = q("#fontWeight");
  if (fw) fw.oninput = () => {
    $("#fontWeightVal").textContent = fw.value;
    saveUI({ fontWeight: parseInt(fw.value, 10) });
  };

  const bgvPick = q("#bgvPick");
  if (bgvPick) bgvPick.onclick = async () => {
    const p = await importAsset("bg", { mode: "file", filter: "video", start: App.env.home, title: "选择背景视频" });
    if (!p) return;
    await saveUI({ bgVideo: p });
    toast("背景视频已设置", "ok");
    refreshSettings();
  };
  const bgvClear = q("#bgvClear");
  if (bgvClear) bgvClear.onclick = async () => { await saveUI({ bgVideo: "" }); refreshSettings(); };

  const kbdSw = q("#kbdSw");
  if (kbdSw) kbdSw.onclick = async () => {
    await saveUI({ keyboard: !App.ui.keyboard });
    kbdSw.classList.toggle("on", !!App.ui.keyboard);
  };
  const kbdHelp = q("#kbdHelp");
  if (kbdHelp) kbdHelp.onclick = openShortcuts;
}

