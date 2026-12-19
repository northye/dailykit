/* ================== DailyKit 前端 ================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const enc = encodeURIComponent;

const App = {
  ui: {}, env: {}, paths: {}, chains: [], notes: "",
  video: null, jobs: [], view: "video", tool: "volume",
  forms: {
    volume: { gainDb: -6, mode: "gain", format: "auto", outDir: "" },
    split: { cut: 0, mode: "fast", format: "auto", outDir: "" },
    insert: { insert: null, insertInfo: null, at: 0, outDir: "" },
  },
  _jobsJson: "",
};

const THEMES = [
  { id: "midnight", name: "深空", bg: "#070910", panel: "#12161f", accent: "#7c8cff" },
  { id: "aurora", name: "极光", bg: "#060d12", panel: "#0d1a20", accent: "#2ee6b0" },
  { id: "cyber", name: "赛博", bg: "#05050a", panel: "#0e0e16", accent: "#00ffc8" },
  { id: "forest", name: "森林", bg: "#070c09", panel: "#0f1712", accent: "#5ee08a" },
  { id: "paper", name: "纸白", bg: "#f4f6fb", panel: "#ffffff", accent: "#4f63e0" },
  { id: "sakura", name: "樱花", bg: "#fdf3f7", panel: "#fffafc", accent: "#ef6b9c" },
  { id: "mono", name: "墨黑", bg: "#0a0a0a", panel: "#141414", accent: "#dddddd" },
];
const ACCENTS = ["#7c8cff", "#a06bff", "#2ee6b0", "#00c2ff", "#ff8a3d", "#ff5d8f", "#ffd166", "#5ee08a"];

/* ---------------- 工具 ---------------- */
let _offline = false;
function offlineBanner() {
  if (_offline) return;
  _offline = true;
  const d = document.createElement("div");
  d.id = "offlineBanner";
  d.style.cssText = "position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:300;display:flex;align-items:center;gap:12px;padding:10px 16px;border-radius:12px;background:#2b1620;border:1px solid rgba(255,107,129,.45);color:#ff9aa8;font-size:.82rem;box-shadow:0 14px 40px rgba(0,0,0,.45)";
  d.innerHTML = '<span>⚠ 和本地后台的连接断了（程序可能已退出），关掉这个窗口后重新双击桌面「日常工坊」即可</span><button class="btn sm">重新连接</button>';
  d.querySelector("button").onclick = () => location.reload();
  document.body.appendChild(d);
}
function clearOffline() {
  if (!_offline) return;
  _offline = false;
  const b = document.getElementById("offlineBanner");
  if (b) b.remove();
}

async function api(path, opt = {}) {
  const o = { method: opt.method || "GET", headers: {} };
  if (opt.body !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(opt.body); }
  let r;
  try {
    r = await fetch(path, o);
  } catch (e) {
    offlineBanner();
    throw new Error("本地服务没有响应");
  }
  if (r.ok) clearOffline();
  const t = await r.text();
  let d = {};
  try { d = t ? JSON.parse(t) : {}; } catch (e) { throw new Error("服务返回异常: " + t.slice(0, 160)); }
  if (!r.ok) throw new Error(d.error || ("请求失败 " + r.status));
  return d;
}

function toast(msg, type = "") {
  const box = $("#toasts");
  const t = document.createElement("div");
  t.className = "toast " + type;
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => { t.style.opacity = "0"; t.style.transform = "translateY(8px)"; t.style.transition = "all .3s"; }, 2600);
  setTimeout(() => t.remove(), 3000);
}

const fmtClock = (s) => {
  s = Math.max(0, s || 0);
  const m = Math.floor(s / 60), sec = Math.floor(s % 60), h = Math.floor(m / 60);
  return h ? h + ":" + String(m % 60).padStart(2, "0") + ":" + String(sec).padStart(2, "0")
           : m + ":" + String(sec).padStart(2, "0");
};
const fmtPrecise = (s) => {
  s = Math.max(0, s || 0);
  const base = fmtClock(s);
  return base + "." + Math.floor((s % 1) * 10);
};
const fmtSize = (b) => {
  if (!b) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = Math.floor(Math.log(b) / Math.log(1024));
  i = Math.max(0, Math.min(u.length - 1, i));
  return (b / Math.pow(1024, i)).toFixed(i > 1 ? 1 : 0) + " " + u[i];
};
function parseTime(str) {
  str = String(str || "").trim();
  if (!str) return 0;
  if (/^\d+(\.\d+)?$/.test(str)) return parseFloat(str);
  const p = str.split(":").map((x) => parseFloat(x) || 0);
  return p.reduce((a, b) => a * 60 + b, 0);
}
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------------- 启动 ---------------- */
async function boot() {
  try {
    const s = await api("/api/state");
    App.ui = s.ui || {};
    App.env = s.env || {};
    App.paths = s.paths || {};
    App.chains = s.chains || [];
    App.notes = s.notes || "";
    App.version = s.version || "";
    App.buildDate = s.buildDate || "";
    App.forms.volume.outDir = App.paths.outDir || App.env.outDir || "";
    App.forms.split.outDir = App.forms.volume.outDir;
    App.forms.insert.outDir = App.forms.volume.outDir;
  } catch (e) {
    toast("无法连接本地服务: " + e.message, "err");
  }
  applyUI();
  renderNav();
  if (window.pluginBoot) pluginBoot();
  if (window.applyPersonal) applyPersonal();
  if (window.initGlobalShortcuts) initGlobalShortcuts();
  if (window.versionBoot) versionBoot();
  moodInit();
  miniCalBoot();
  const hraw = location.hash.replace(/^#/, "");
  const params = new URLSearchParams(hraw);
  const wantView = params.get("view") || (/^[a-z][a-z0-9:_-]*$/.test(hraw) ? hraw : null);
  if (params.get("tab") && typeof DATA_V !== "undefined") DATA_V.tab = params.get("tab");
  if (params.get("ctype") && typeof CHART !== "undefined") CHART.type = params.get("ctype");
  window.__paintFromParam = !!params.get("img");
  if (typeof CALC !== "undefined") {
    if (params.get("expr")) { CALC.src = params.get("expr"); CALC.tab = "calc"; }
    if (params.get("tab") === "graph") CALC.tab = "graph";
    if (params.get("tab") === "flow") {
      CALC.tab = "flow";
      if (params.get("help") === "1") setTimeout(() => { if (window.flowHelp) flowHelp(); }, 700);
      const fr = params.get("flowrun");
      if (fr != null) setTimeout(() => {
        const i = document.getElementById("flowInput");
        if (i) { i.value = fr; if (window.flowRunUI) flowRunUI(); }
      }, 900);
    }
  }
  go(VIEWS.some((v) => v.id === wantView) ? wantView : "video");
  if (params.get("img") && window.paintOpenImage) paintOpenImage(params.get("img"), true);
  if (params.get("v")) {
    loadVideo(params.get("v")).then(() => {
      if (params.get("tool")) { App.tool = params.get("tool"); renderVideo($("#view")); }
    });
  }
  setInterval(pollJobs, 1000);
  pollJobs();
  if (!App.env.ffmpeg) {
    const v = $("#view");
    v.insertAdjacentHTML("afterbegin", '<div class="banner">⚠ 未检测到 ffmpeg，视频功能不可用。请运行 tools/setup_runtime.py 或把 ffmpeg.exe 放进 bin 目录。</div>');
  }
}

function applyUI() {
  const u = App.ui || {};
  const h = document.documentElement;
  h.dataset.theme = u.theme || "midnight";
  h.dataset.nav = u.nav || "side";
  h.dataset.glass = u.glass ? "1" : "0";
  h.dataset.aurora = u.aurora ? "1" : "0";
  h.dataset.motion = u.motion ? "1" : "0";
  h.style.setProperty("--accent", u.accent || "#7c8cff");
  h.style.setProperty("--accent2", "color-mix(in srgb, " + (u.accent || "#7c8cff") + " 50%, #d06bff)");
  h.style.setProperty("--radius", (u.radius == null ? 16 : u.radius) + "px");
  h.style.setProperty("--fs-scale", u.fontScale || 1);
  const bg = $("#bg-image");
  if (u.bgImage) {
    bg.style.backgroundImage = "url(\"/api/media?path=" + enc(u.bgImage) + "\")";
    h.dataset.bg = "1";
  } else {
    h.dataset.bg = "0";
    bg.style.backgroundImage = "";
  }
  h.style.setProperty("--wallpaper-dim", u.wallpaperDim == null ? 0.55 : u.wallpaperDim);
  $("#user-css").textContent = u.customCss || "";
}

async function saveUI(patch, quiet = true) {
  Object.assign(App.ui, patch);
  applyUI();
  if (window.applyPersonal) applyPersonal();
  try { await api("/api/ui", { method: "POST", body: patch }); }
  catch (e) { if (!quiet) toast("保存失败: " + e.message, "err"); }
}

/* ---------------- 每日心情 ---------------- */
const MOOD_EMOJI = ["😖", "😞", "🙁", "😕", "😐", "😐", "🙂", "😊", "😄", "😁", "🤩"];
const MOOD_TEXT = ["很糟", "很不好", "低落", "有点闷", "一般", "还行", "还不错", "挺好", "开心", "很棒", "超级棒"];
const MOOD = { date: "", value: null, timer: null };

function moodToday() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

async function moodInit() {
  MOOD.date = moodToday();
  try {
    const r = await api("/api/calendar/day?date=" + MOOD.date);
    const m = (r.day || {}).mood;
    moodSet(m === undefined || m === null ? null : m);
  } catch (e) { moodSet(null); }
  const rng = $("#moodRange");
  if (rng) rng.oninput = () => { moodSet(parseInt(rng.value, 10)); moodSave(); };
}

function moodSet(v) {
  MOOD.value = v;
  const em = $("#moodEmoji"), val = $("#moodVal"), rng = $("#moodRange");
  if (!em) return;
  const has = v !== null && v !== undefined && !isNaN(v);
  em.textContent = has ? MOOD_EMOJI[v] : "🙂";
  val.textContent = has ? v : "—";
  if (rng) rng.value = has ? v : 5;
  const tip = $("#moodText");
  if (tip) tip.textContent = has ? MOOD_TEXT[v] : "拖动滑块";
}

function moodSave() {
  clearTimeout(MOOD.timer);
  MOOD.timer = setTimeout(async () => {
    try {
      await api("/api/calendar/day", { method: "POST", body: { date: MOOD.date, mood: MOOD.value } });
      toast("今天心情 " + MOOD.value + " 分 · " + MOOD_TEXT[MOOD.value], "ok");
    } catch (e) { toast("心情保存失败：" + e.message, "err"); }
  }, 450);
}

/* ---------------- 导航 ---------------- */
const ICONS = {
  video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M10 9.2l5 2.8-5 2.8z" fill="currentColor" stroke="none"/></svg>',
  rocket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2"/><path d="M9 15l-2.5-2.5C8 7 12 3.5 20 3.5c0 8-3.5 12-9 13.5z"/><circle cx="15" cy="8.5" r="1.6"/></svg>',
  note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 4.5h11l3.5 3.5v11.5H5z"/><path d="M8 10h8M8 14h6"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><rect x="6.5" y="12.5" width="4" height="4" rx="1" fill="currentColor" stroke="none"/></svg>',
  tiers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="18" height="4.4" rx="1.6"/><rect x="3" y="10" width="18" height="4.4" rx="1.6"/><rect x="3" y="16" width="18" height="4.4" rx="1.6"/></svg>',
  calc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="2.5" width="16" height="19" rx="3"/><rect x="7" y="5.5" width="10" height="4" rx="1"/><path d="M8 13h2m4 0h2M8 17h2m4 0h2"/></svg>',
  paint: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3.5" width="18" height="17" rx="3"/><circle cx="8" cy="8.5" r="1.5"/><path d="M3.5 17l5-5 3.5 3.5 3.2-3.2L20.5 17"/></svg>',
  tools: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M14.5 5.5a3.5 3.5 0 004.8 4.8L21 8.6 15.4 3l-1.7 1.7a3.5 3.5 0 00.8 4.8z"/><path d="M13.5 8.5L4 18v2h2l9.5-9.5"/></svg>',
  plugin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9 4.5a2 2 0 114 0V6h3.2A1.8 1.8 0 0118 7.8V10h1.3a2 2 0 110 4H18v2.2a1.8 1.8 0 01-1.8 1.8H13v-1.3a2 2 0 10-4 0V18H6.8A1.8 1.8 0 015 16.2V13h1.3a2 2 0 100-4H5V7.8A1.8 1.8 0 016.8 6H9z"/></svg>',
  blocks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><path d="M17.2 13.6v7.3M13.6 17.2h7.3"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.6 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.6-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
};
const VIEWS = [
  { id: "video", name: "视频工坊", icon: "video", title: "视频工坊", sub: "导入视频，调音量、剪两段、在任意一帧插入片段" },
  { id: "calendar", name: "日历", icon: "calendar", hidden: true, title: "日历", sub: "农历 / 阳历对照，记下重要的日子和每天的心情" },
  { id: "paint", name: "图片", icon: "paint", title: "图片编辑", sub: "画笔、形状、抠图去背景、贴图合成，导出透明 PNG" },
  { id: "calc", name: "计算", icon: "calc", title: "计算器 & 函数图像", sub: "真分数排版、三角函数、导数、解方程，还能画函数曲线" },
  { id: "data", name: "数据", icon: "tiers", title: "数据", sub: "分级表 + 饼图 / 雷达图 / 折线图 / 组合图，都能一键导出图片" },
  { id: "tools", name: "小工具", icon: "tools", title: "小工具", sub: "鼠标连点器、快捷键表，之后还会往里加" },
  { id: "blocks", name: "积木", icon: "blocks", title: "积木编程", sub: "拖积木拼流程：判断、循环、变量、函数，点一下就能跑" },
  { id: "plugins", name: "插件", icon: "plugin", title: "插件", sub: "安装 .zip 扩展，给 DailyKit 加新功能" },
  { id: "chains", name: "启动链", icon: "rocket", title: "启动链", sub: "一键按顺序打开一组程序、文件夹和网址" },
  { id: "notes", name: "便签", icon: "note", title: "便签", sub: "随手记录，自动保存" },
  { id: "settings", name: "设置", icon: "gear", title: "设置", sub: "主题、外观、输出位置与高级选项" },
];

function renderNav() {
  const nav = $("#nav");
  nav.innerHTML = VIEWS.filter((v) => !v.hidden).map((v) =>
    '<div class="nav-item' + (App.view === v.id ? " active" : "") + '" data-view="' + esc(v.id) + '">' +
      ICONS[v.icon] + "<span>" + esc(v.name) + "</span></div>"
  ).join("");
  $$("#nav .nav-item").forEach((n) => n.onclick = () => go(n.dataset.view));
}

/* ---------------- 侧边栏小月历 ---------------- */
const MINI = { y: 0, m: 0, cells: [], notes: {} };

function miniCalBoot() {
  const t = new Date();
  MINI.y = t.getFullYear();
  MINI.m = t.getMonth() + 1;
  miniCalLoad();
}

async function miniCalLoad() {
  try {
    const r = await api("/api/calendar?year=" + MINI.y + "&month=" + MINI.m);
    MINI.cells = r.cells || [];
    MINI.notes = r.notes || {};
  } catch (e) { MINI.cells = []; }
  miniCalPaint();
}

function miniCalOpen(date) {
  if (typeof CAL !== "undefined") {
    if (date) {
      CAL.y = parseInt(date.slice(0, 4), 10);
      CAL.m = parseInt(date.slice(5, 7), 10);
      CAL.sel = date;
    } else {
      CAL.y = 0;
      CAL.sel = "";
    }
  }
  go("calendar");
}

function miniCalPaint() {
  const box = $("#miniCal");
  if (!box) return;
  const d = new Date();
  const today = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const wd = ["日", "一", "二", "三", "四", "五", "六"].map((w) => '<div class="mini-wd">' + w + "</div>").join("");
  const cells = MINI.cells.map((c) => {
    const cls = ["mini-cell"];
    if (!c.inMonth) cls.push("out");
    if (c.week === 6 || c.week === 7) cls.push("we");
    if (c.date === today) cls.push("today");
    if (MINI.notes[c.date]) cls.push("has");
    return '<div class="' + cls.join(" ") + '" data-date="' + c.date + '" title="' + esc(c.lunarText || "") + " " + esc(c.label || "") + '">' + c.day + "</div>";
  }).join("");
  box.innerHTML =
    '<div class="mini-head"><button class="nav" data-nav="-1">‹</button>' +
      '<span class="t" data-open="1">' + MINI.y + " 年 " + MINI.m + ' 月</span>' +
      '<button class="nav" data-nav="1">›</button></div>' +
    '<div class="mini-grid">' + wd + cells + "</div>";
  $$("[data-nav]", box).forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    let m = MINI.m + parseInt(b.dataset.nav, 10);
    let y = MINI.y;
    if (m > 12) { m = 1; y++; }
    if (m < 1) { m = 12; y--; }
    MINI.y = y; MINI.m = m;
    miniCalLoad();
  });
  const t = $("[data-open]", box);
  if (t) t.onclick = () => miniCalOpen("");
  $$(".mini-cell", box).forEach((el) => el.onclick = () => miniCalOpen(el.dataset.date));
}

function go(view) {
  App.view = view;
  const meta = VIEWS.find((v) => v.id === view);
  $("#pageTitle").textContent = meta.title;
  $("#pageSub").textContent = meta.sub;
  $("#topActions").innerHTML = '<button class="btn sm" id="btnJobs">⚡ 任务<span class="job-badge" id="jobBadge"></span></button>';
  const jb = $("#btnJobs");
  if (jb) jb.onclick = openJobs;
  $$("#nav .nav-item").forEach((n) => n.classList.toggle("active", n.dataset.view === view));
  if (location.hash !== "#" + view) history.replaceState(null, "", "#" + view);
  const box = $("#view");
  box.innerHTML = "";
  if (view === "video") renderVideo(box);
  else if (view === "calendar") window.renderCalendar(box);
  else if (view === "paint") window.renderPaint(box);
  else if (view === "calc") window.renderCalc(box);
  else if (view === "data") window.renderData(box);
  else if (view === "tools") window.renderToolsView(box);
  else if (view === "blocks") window.renderBlocksView(box);
  else if (view === "plugins") window.renderPluginsView(box);
  else if (view.startsWith("plugin:")) window.renderPluginView(view.slice(7), box);
  else if (view === "chains") renderChains(box);
  else if (view === "notes") renderNotes(box);
  else if (view === "settings") renderSettings(box);
}

/* ---------------- 弹窗 ---------------- */
function modal(inner, opts = {}) {
  const back = document.createElement("div");
  back.className = "modal-back";
  back.innerHTML = '<div class="modal ' + (opts.wide ? "wide" : "") + '">' +
    '<div class="modal-head"><h3>' + esc(opts.title || "") + '</h3><button class="btn sm ghost" data-x>关闭</button></div>' +
    '<div class="modal-body">' + inner + '</div>' +
    (opts.footer ? '<div class="modal-foot">' + opts.footer + "</div>" : "") + "</div>";
  $("#modalRoot").appendChild(back);
  const close = () => back.remove();
  back.addEventListener("click", (e) => { if (e.target === back) close(); });
  back.querySelector("[data-x]").onclick = close;
  return { root: back, close };
}

/* ---------------- 文件选择器 ---------------- */
function picker(opts = {}) {
  return new Promise((resolve) => {
    const mode = opts.mode || "file";
    const filter = opts.filter || "all";
    let cur = opts.start || App.env.home || "";
    let resolved = false;

    const back = document.createElement("div");
    back.className = "modal-back";
    back.innerHTML = '<div class="modal wide"><div class="modal-head"><h3>' + esc(opts.title || (mode === "dir" ? "选择文件夹" : "选择文件")) +
      '</h3><button class="btn sm ghost" data-x>关闭</button></div><div class="modal-body">' +
      '<div class="drive-row" id="drives"></div>' +
      '<div class="picker-bar"><button class="btn sm" id="pkUp">↑ 上一级</button>' +
      '<div class="picker-path" id="pkPath">…</div>' +
      (opts.extraTab ? '<button class="btn sm" id="pkApps">' + esc(opts.extraTab) + '</button>' : "") +
      (mode === "dir" ? '<button class="btn sm primary" id="pkChoose">选择此文件夹</button>' : "") +
      '</div><div class="picker-list" id="pkList"><div class="empty">加载中…</div></div></div></div>';
    $("#modalRoot").appendChild(back);

    const done = (p) => { resolved = true; back.remove(); resolve(p || null); };
    const closeX = () => { if (!resolved) resolve(null); back.remove(); };
    back.querySelector("[data-x]").onclick = closeX;
    back.addEventListener("click", (e) => { if (e.target === back) closeX(); });

    const listEl = back.querySelector("#pkList");
    const pathEl = back.querySelector("#pkPath");
    const drivesEl = back.querySelector("#drives");

    async function showDrives() {
      try {
        const d = await api("/api/fs/drives");
        drivesEl.innerHTML = d.drives.map((x) => '<button class="btn sm ghost" data-d="' + esc(x.path) + '">💽 ' + esc(x.name) + "</button>").join("");
        $$("[data-d]", drivesEl).forEach((b) => b.onclick = () => load(b.dataset.d));
      } catch (e) { drivesEl.innerHTML = ""; }
    }

    async function load(p) {
      listEl.innerHTML = '<div class="empty">加载中…</div>';
      try {
        const d = await api("/api/fs/list?path=" + enc(p) + "&filter=" + filter);
        cur = d.path;
        pathEl.textContent = d.path;
        pathEl.title = d.path;
        let html = "";
        if (d.parent) html += '<div class="picker-row" data-go="' + esc(d.parent) + '"><span class="ic">↩</span><span class="nm">..</span></div>';
        html += d.dirs.map((x) => '<div class="picker-row" data-go="' + esc(x.path) + '"><span class="ic">📁</span><span class="nm">' + esc(x.name) + "</span></div>").join("");
        html += d.files.map((x) => '<div class="picker-row" data-file="' + esc(x.path) + '"><span class="ic">' + (filter === "video" ? "🎬" : "📄") + '</span><span class="nm">' + esc(x.name) + '</span><span class="sz">' + fmtSize(x.size) + "</span></div>").join("");
        if (!html) html = '<div class="empty">这里没有可选项</div>';
        listEl.innerHTML = html;
        $$("[data-go]", listEl).forEach((r) => r.onclick = () => load(r.dataset.go));
        $$("[data-file]", listEl).forEach((r) => r.onclick = () => done(r.dataset.file));
      } catch (e) {
        listEl.innerHTML = '<div class="empty">' + esc(e.message) + "</div>";
      }
    }

    back.querySelector("#pkUp").onclick = () => {
      const up = cur.replace(/[\\/][^\\/]*$/, "");
      if (up && up !== cur) load(up.length === 2 ? up + "\\" : up);
    };
    const choose = back.querySelector("#pkChoose");
    if (choose) choose.onclick = () => done(cur);

    const appsBtn = back.querySelector("#pkApps");
    if (appsBtn) appsBtn.onclick = async () => {
      listEl.innerHTML = '<div class="empty">读取开始菜单…</div>';
      try {
        const d = await api("/api/apps");
        listEl.innerHTML = d.apps.length
          ? d.apps.map((a) => '<div class="picker-row" data-file="' + esc(a.path) + '"><span class="ic">🚀</span><span class="nm">' + esc(a.name) + "</span></div>").join("")
          : '<div class="empty">没有找到已安装的程序</div>';
        $$("[data-file]", listEl).forEach((r) => r.onclick = () => done(r.dataset.file));
      } catch (e) { listEl.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; }
    };

    showDrives();
    load(cur);
  });
}

/* ---------------- 任务 ---------------- */
async function startJob(type, params, title) {
  try {
    const j = await api("/api/jobs", { method: "POST", body: { type, params, title } });
    App.jobs.unshift(j);
    renderJobs();
    pollJobs();
    toast("已加入任务：" + j.title, "ok");
  } catch (e) { toast("创建任务失败: " + e.message, "err"); }
}

async function pollJobs() {
  try {
    const r = await api("/api/jobs");
    const s = JSON.stringify(r.jobs);
    if (s !== App._jobsJson) {
      const before = App._statusMap || {};
      r.jobs.forEach((j) => {
        const was = before[j.id];
        if (was && was !== j.status) {
          if (j.status === "done") toast("「" + j.title + "」处理完成", "ok");
          else if (j.status === "error") toast("「" + j.title + "」失败", "err");
        }
      });
      App._statusMap = {};
      r.jobs.forEach((j) => { App._statusMap[j.id] = j.status; });
      App._jobsJson = s;
      App.jobs = r.jobs;
      renderJobs();
      const active = r.jobs.filter((j) => j.status === "running" || j.status === "queued").length;
      const badge = $("#jobBadge");
      if (badge) {
        badge.textContent = active ? String(active) : "";
        badge.classList.toggle("on", !!active);
      }
    }
  } catch (e) { /* 静默 */ }
}

function renderJobs() {
  const boxes = $$("[data-jobs]");
  const jobs = App.jobs || [];
  const cnt = $("#jobCount");
  if (cnt) cnt.textContent = jobs.length ? jobs.length + " 条" : "";
  boxes.forEach((box) => {
    if (!jobs.length) {
      box.innerHTML = '<div class="job-empty">' +
        '<div class="je-ico">⚡</div>' +
        '<div class="je-t">还没有任务</div>' +
        '<div class="je-s">在「视频工坊」里点 <b>开始处理</b> 或 <b>导出成片</b>，任务就会出现在这里，<br>' +
        "可以看进度、取消、以及打开处理好的文件。</div>" +
        "</div>";
      return;
    }
    box.innerHTML = jobs.map((j) => {
      const st = j.status;
      const stName = { queued: "排队中", running: "进行中", done: "完成", error: "失败", cancelled: "已取消" }[st] || st;
      const out = (j.outputs || [])[0];
      return '<div class="job-item" data-job="' + j.id + '">' +
        '<div class="job-head"><span class="job-title" title="' + esc(j.title) + '">' + esc(j.title) + '</span>' +
        '<span class="job-state ' + st + '">' + stName + "</span></div>" +
        '<div class="bar"><i style="width:' + (j.progress || 0) + '%"></i></div>' +
        '<div class="job-meta"><span>' + esc(j.message || "") + "</span><span class=spacer></span>" +
        (st === "running" ? '<span>' + (j.progress || 0).toFixed(0) + "%</span>" + (j.speed ? "<span>" + esc(j.speed) + "</span>" : "") : "") + "</div>" +
        (j.error ? '<div class="job-err">' + esc(j.error) + "</div>" : "") +
        '<div class="row" style="margin-top:8px;gap:6px">' +
        (out && st === "done" ? '<button class="btn sm" data-act="reveal" data-path="' + esc(out) + '">打开所在位置</button>' : "") +
        (out && st === "done" ? '<button class="btn sm" data-act="open" data-path="' + esc(out) + '">播放</button>' : "") +
        (st === "running" || st === "queued" ? '<button class="btn sm danger" data-act="cancel">取消</button>' : "") +
        "</div></div>";
    }).join("");
    $$("[data-act]", box).forEach((b) => b.onclick = () => {
      const p = b.dataset.path;
      if (b.dataset.act === "reveal") revealPath(p);
      else if (b.dataset.act === "open") openPath(p);
      else if (b.dataset.act === "cancel") cancelJob(b.closest("[data-job]").dataset.job);
    });
  });
}
function openJobs() {
  const m = modal(
    '<div class="job-help">' +
      '<b>任务是什么？</b> 视频的音量、剪切、插入、导出都在后台跑，关掉这个窗口也会继续。' +
      '<br><b>怎么产生？</b> 在「视频工坊」设置好参数后点「开始处理」，它就会排到这里。' +
      '<br><b>能做什么？</b> 看进度、取消、处理完直接打开文件或打开所在文件夹。' +
    '</div>' +
    '<div data-jobs style="max-height:52vh;overflow:auto"></div>',
    { title: "任务队列", footer: '<button class="btn sm" id="jobOutDir">打开输出文件夹</button><div class="spacer"></div><button class="btn primary" id="jobClose">关闭</button>' }
  );
  renderJobs();
  setTimeout(renderJobs, 50);
  const c = m.root.querySelector("#jobClose");
  if (c) c.onclick = m.close;
  const o = m.root.querySelector("#jobOutDir");
  if (o) o.onclick = () => revealPath(App.env.outDir || App.paths.outDir || "");
  return m;
}
async function revealPath(p) { await api("/api/reveal", { method: "POST", body: { path: p } }); }
async function openPath(p) { await api("/api/open", { method: "POST", body: { path: p } }); }
async function cancelJob(id) { await api("/api/cancel", { method: "POST", body: { id } }); pollJobs(); }

/* ---------------- 视频视图 ---------------- */
let VID = null;

function renderVideo(box) {
  if (!App.video) {
    box.innerHTML =
      '<div class="video-layout"><div class="col-main">' +
      '<div class="dropzone" id="dz"><div class="dz-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 16V4m0 0L8 8m4-4l4 4"/><path d="M4 15v3.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V15"/></svg></div>' +
      '<h3>选择一个视频开始</h3><p>支持 MP4 / MKV / MOV / AVI / WebM 等常见格式</p>' +
      '<p style="font-size:.72rem">也可以直接把文件<b>拖进窗口</b>，或复制文件后按 <b>Ctrl+V</b></p>' +
      '<button class="btn primary" id="dzBtn">浏览文件</button>' +
      '<p style="margin-top:6px;font-size:.7rem">提示：本程序直接读写本地文件，不会上传任何内容</p></div>' +
      videoInfoCards() + "</div>" + jobsRail() + "</div>";
    $("#dz").onclick = async (e) => { if (e.target.id !== "dzBtn") { }; };
    $("#dzBtn").onclick = (e) => { e.stopPropagation(); chooseVideo(); };
    $("#dz").oncontextmenu = (e) => e.preventDefault();
    renderJobs();
    return;
  }
  const info = App.video;
  const v = info.video || {};
  box.innerHTML =
    '<div class="video-layout"><div class="col-main">' +
      '<div class="card">' +
        '<div class="row" style="margin-bottom:12px"><div class="file-name">🎞<span title="' + esc(info.path) + '">' + esc(info.name) + "</span></div>" +
        '<div class="spacer"></div><button class="btn sm" id="btnChange">换一个视频</button></div>' +
        '<div class="player-shell" id="playerShell"></div>' +
        '<div class="transport"><button class="btn icon" id="btnPlay" title="播放/暂停">▶</button>' +
        '<span class="time-read"><b id="tCur">0:00.0</b> / ' + fmtClock(info.duration) + "</span>" +
        '<input type="range" id="seek" min="0" max="1000" value="0">' +
        '<span class="chip" id="frameChip">帧 0</span></div>' +
        '<div class="row wrap" style="margin-top:12px;gap:8px">' +
          '<button class="btn sm" id="btnMark">✂ 把当前位置设为切点</button>' +
          '<button class="btn sm" id="btnSnap">⤓ 导出这一帧</button>' +
          '<span class="chip">切点 <b id="cutLabel">—</b></span>' +
        "</div>" +
        '<div class="meta-grid">' +
          (v.width ? '<span class="chip">' + v.width + "×" + v.height + "</span>" : "") +
          (v.fps ? '<span class="chip">' + v.fps + " fps</span>" : "") +
          (v.codec ? '<span class="chip">视频 ' + esc(v.codec) + "</span>" : "") +
          '<span class="chip">时长 ' + fmtClock(info.duration) + "</span>" +
          '<span class="chip">' + fmtSize(info.size) + "</span>" +
          (info.hasAudio ? '<span class="chip accent">音轨 ' + esc(info.audioCodec) + " · " + info.audioChannels + "ch</span>" : '<span class="chip">无音轨</span>') +
        "</div>" +
      "</div>" +
      '<div class="tool-tabs" id="toolTabs">' +
        ["volume", "split", "insert", "timeline"].map((t) => '<button class="tab' + (App.tool === t ? " on" : "") + '" data-tool="' + t + '">' +
          ({ volume: "🔊 整体音量", split: "✂ 剪成两段", insert: "🎬 插入视频", timeline: "🎞 时间轴" })[t] + "</button>").join("") +
      "</div>" +
      '<div id="toolPanel"></div>' +
    "</div>" + jobsRail() + "</div>";

  mountPlayer();
  $("#btnChange").onclick = chooseVideo;
  $$("#toolTabs .tab").forEach((t) => t.onclick = () => { App.tool = t.dataset.tool; renderVideo($("#view")); });
  renderTool();
  renderJobs();
  updateCutLabel();
}

function jobsRail() {
  return '<aside class="col-rail"><div class="card"><h4 class="card-title">任务队列<span class="sub" id="jobCount"></span></h4>' +
    '<div data-jobs></div></div>' +
    '<div class="card flat" style="margin-top:14px"><h4 class="card-title">小提示</h4>' +
    '<div class="hint">· 调整音量只重编码音轨，画质不受影响<br>· 剪成两段选「快速」不重编码，秒出结果，但切点会落在最近的关键帧<br>· 插入视频会统一分辨率和帧率，输出 MP4</div></div></aside>';
}

function videoInfoCards() {
  return '<div class="card flat" style="margin-top:16px"><h4 class="card-title">能做什么</h4>' +
    '<div class="tool-grid"><div class="hint"><b style="color:var(--text)">🔊 整体音量</b><br>把整个视频的声音统一调大/调小，或做响度标准化，也可以直接静音。</div>' +
    '<div class="hint"><b style="color:var(--text)">✂ 剪成两段</b><br>在任意位置一刀切成两个文件，可选无损秒切或逐帧精准。</div>' +
    '<div class="hint"><b style="color:var(--text)">🎬 插入视频</b><br>在指定的一帧位置插入另一个视频，自动统一尺寸和帧率。</div>' +
    '<div class="hint"><b style="color:var(--text)">⤓ 导出帧</b><br>把当前画面保存成 PNG 图片。</div></div></div>';
}

async function chooseVideo() {
  const p = await picker({ mode: "file", filter: "video", start: App.paths.lastVideoDir || App.env.home, title: "选择视频文件" });
  if (!p) return;
  await loadVideo(p);
}

async function loadVideo(path) {
  toast("正在读取视频信息…");
  try {
    const info = await api("/api/probe?path=" + enc(path));
    App.video = info;
    App.tool = "volume";
    App.forms.split.cut = 0;
    App.forms.insert.at = 0;
    App.paths.lastVideoDir = info.dir;
    api("/api/paths", { method: "POST", body: { lastVideoDir: info.dir } }).catch(() => {});
    VID = null;
    renderVideo($("#view"));
    if (!info.video) toast("这个文件没有视频轨，只能处理音频", "err");
  } catch (e) { toast("读取失败: " + e.message, "err"); }
}

function mountPlayer() {
  const shell = $("#playerShell");
  if (!shell) return;
  if (!VID) {
    const el = document.createElement("video");
    el.controls = false;
    el.preload = "metadata";
    el.src = "/api/media?path=" + enc(App.video.path);
    el.onerror = () => {
      shell.innerHTML = '<div class="empty" style="color:#8a93a6">浏览器无法直接预览这个编码<br>（仍可正常剪辑）</div>';
    };
    VID = { el, time: 0 };
  }
  shell.appendChild(VID.el);
  const el = VID.el;
  const seek = $("#seek");
  el.ontimeupdate = () => {
    if (el.duration) {
      seek.value = (el.currentTime / el.duration) * 1000;
      const pct = (seek.value / 10) + "%";
      seek.style.setProperty("--p", pct);
    }
    $("#tCur").textContent = fmtPrecise(el.currentTime);
    const fps = (App.video.video || {}).fps || 30;
    $("#frameChip").textContent = "帧 " + Math.round(el.currentTime * fps);
    VID.time = el.currentTime;
  };
  el.onplay = () => { $("#btnPlay").textContent = "❚❚"; };
  el.onpause = () => { $("#btnPlay").textContent = "▶"; };
  $("#btnPlay").onclick = () => { el.paused ? el.play() : el.pause(); };
  seek.oninput = () => {
    if (el.duration) el.currentTime = (seek.value / 1000) * el.duration;
    seek.style.setProperty("--p", (seek.value / 10) + "%");
  };
  const gain = $("[data-gain-range]");
  if (gain) gain.dataset.ready = "1";
}

function currentTime() {
  if (VID && VID.el && !isNaN(VID.el.currentTime)) return VID.el.currentTime;
  return 0;
}
function seekTo(t) {
  if (VID && VID.el) { VID.el.currentTime = Math.max(0, t); }
}

function updateCutLabel() {
  const lab = $("#cutLabel");
  if (!lab) return;
  const c = App.forms.split.cut;
  lab.textContent = c ? fmtPrecise(c) : "—";
}
function setCut(t) {
  App.forms.split.cut = Math.max(0, Math.min(App.video.duration - 0.05, t));
  App.forms.insert.at = App.forms.split.cut;
  updateCutLabel();
  toast("切点已设为 " + fmtPrecise(App.forms.split.cut), "ok");
  if (App.tool === "split" || App.tool === "insert") renderTool();
}

/* ---------------- 工具面板 ---------------- */
function outDirField(key) {
  const val = App.forms[key].outDir || App.env.outDir;
  return '<div class="field"><label>输出到</label><div class="path-box">' +
    '<input type="text" id="out_' + key + '" value="' + esc(val) + '" readonly>' +
    '<button class="btn sm" data-out-pick="' + key + '">选择</button>' +
    '<button class="btn sm ghost" data-out-open="' + key + '">打开</button></div></div>';
}

function bindOutDir(root, key) {
  const inp = $("#out_" + key, root);
  const pick = $('[data-out-pick="' + key + '"]', root);
  const open = $('[data-out-open="' + key + '"]', root);
  if (pick) pick.onclick = async () => {
    const p = await picker({ mode: "dir", start: App.forms[key].outDir || App.env.outDir, title: "选择输出文件夹" });
    if (p) { App.forms[key].outDir = p; inp.value = p; }
  };
  if (open) open.onclick = () => { const p = inp.value; if (p) api("/api/open", { method: "POST", body: { path: p } }); };
}

function renderTool() {
  const box = $("#toolPanel");
  if (!box) return;
  if (App.tool !== "timeline" && window.tlDetach) tlDetach();
  if (App.tool === "volume") toolVolume(box);
  else if (App.tool === "split") toolSplit(box);
  else if (App.tool === "timeline") { if (window.tlRender) tlRender(box); }
  else toolInsert(box);
}

function toolVolume(box) {
  const f = App.forms.volume;
  box.innerHTML = '<div class="tool-grid">' +
    '<div class="card flat">' +
      '<div class="row" style="margin-bottom:6px"><div class="big-value" id="gainVal">' + (f.gainDb > 0 ? "+" : "") + f.gainDb.toFixed(1) + "<small>dB</small></div>" +
      '<div class="spacer"></div><span class="chip accent">整体音量</span></div>' +
      '<input type="range" id="gainRange" min="-30" max="20" step="0.5" value="' + f.gainDb + '">' +
      '<div class="preset-row" style="margin-top:12px">' +
        [-24, -12, -6, -3, 0, 3, 6, 12].map((g) => '<button data-g="' + g + '" class="' + (f.gainDb === g ? "on" : "") + '">' + (g > 0 ? "+" : "") + g + "</button>").join("") +
      "</div>" +
      '<div class="hint" style="margin-top:12px">+6 dB 大约等于音量翻倍，−6 dB 大约减半。人声听不清时先试试 +3 ~ +6。</div>' +
    "</div>" +
    '<div class="card flat">' +
      '<div class="field"><label>处理方式</label><div class="seg block" id="volMode">' +
        '<button data-v="gain" class="' + (f.mode === "gain" ? "on" : "") + '">调整增益</button>' +
        '<button data-v="normalize" class="' + (f.mode === "normalize" ? "on" : "") + '">响度标准化</button>' +
        '<button data-v="mute" class="' + (f.mode === "mute" ? "on" : "") + '">静音</button></div></div>' +
      '<div class="field"><label>输出格式</label><select id="volFmt">' +
        '<option value="auto">自动（推荐，跟随源文件）</option><option value="mp4">MP4</option><option value="mkv">MKV</option></select></div>' +
      outDirField("volume") +
      '<button class="btn primary" id="volRun" style="width:100%;margin-top:4px">开始处理</button>' +
    "</div></div>";

  const rng = $("#gainRange");
  const paint = () => rng.style.setProperty("--p", ((rng.value - (-30)) / 50 * 100) + "%");
  paint();
  rng.oninput = () => {
    f.gainDb = parseFloat(rng.value);
    $("#gainVal").innerHTML = (f.gainDb > 0 ? "+" : "") + f.gainDb.toFixed(1) + "<small>dB</small>";
    paint();
    $$(".preset-row button").forEach((b) => b.classList.toggle("on", parseFloat(b.dataset.g) === f.gainDb));
  };
  $$(".preset-row button").forEach((b) => b.onclick = () => {
    f.gainDb = parseFloat(b.dataset.g);
    rng.value = f.gainDb; rng.oninput();
  });
  $$("#volMode button").forEach((b) => b.onclick = () => {
    f.mode = b.dataset.v;
    $$("#volMode button").forEach((x) => x.classList.toggle("on", x === b));
  });
  const fmt = $("#volFmt"); fmt.value = f.format;
  fmt.onchange = () => { f.format = fmt.value; };
  bindOutDir(box, "volume");
  $("#volRun").onclick = () => {
    if (!App.video) return;
    if (!App.video.hasAudio) return toast("这个视频没有音轨", "err");
    startJob("volume", { input: App.video.path, gainDb: f.gainDb, mode: f.mode, format: f.format, outDir: f.outDir || App.env.outDir }, "调整音量 " + (f.mode === "gain" ? (f.gainDb > 0 ? "+" : "") + f.gainDb + "dB" : f.mode === "mute" ? "静音" : "标准化"));
  };
}

function toolSplit(box) {
  const f = App.forms.split;
  const dur = App.video.duration;
  if (!f.cut) f.cut = Math.min(dur / 2, Math.max(0.5, dur / 2));
  box.innerHTML = '<div class="tool-grid">' +
    '<div class="card flat">' +
      '<div class="field"><label>切点位置</label>' +
        '<div class="row"><input type="text" id="cutTime" value="' + fmtPrecise(f.cut) + '" style="font-family:var(--mono)">' +
        '<button class="btn sm" id="cutNow">用当前位置</button></div>' +
        '<input type="range" id="cutRange" min="0" max="' + dur + '" step="0.05" value="' + f.cut + '">' +
        '<div class="hint">前段 <b id="cutA">0:00</b> ~ <b>' + fmtPrecise(f.cut) + "</b>，后段 <b>" + fmtPrecise(f.cut) + " ~ " + fmtClock(dur) + "</b></div>" +
      "</div>" +
      '<div class="field"><label>切割方式</label><div class="seg block" id="splitMode">' +
        '<button data-v="fast" class="' + (f.mode === "fast" ? "on" : "") + '">快速（无损）</button>' +
        '<button data-v="accurate" class="' + (f.mode === "accurate" ? "on" : "") + '">精准（重编码）</button></div>' +
        '<div class="hint">快速模式直接在关键帧处切，几乎瞬间完成；精准模式逐帧重编码，切点完全准确但耗时较长。</div></div>' +
    "</div>" +
    '<div class="card flat">' +
      '<div class="field"><label>输出格式</label><select id="splitFmt">' +
        '<option value="auto">自动（推荐）</option><option value="mp4">MP4</option><option value="mkv">MKV</option></select></div>' +
      outDirField("split") +
      '<button class="btn primary" id="splitRun" style="width:100%;margin-top:4px">切成两段</button>' +
    "</div></div>";

  const input = $("#cutTime"), rng = $("#cutRange");
  const sync = (val, fromInput) => {
    let v = Math.max(0, Math.min(dur - 0.05, val));
    f.cut = v;
    if (!fromInput) input.value = fmtPrecise(v);
    rng.value = v;
    rng.style.setProperty("--p", (v / dur * 100) + "%");
    $("#cutA").textContent = fmtPrecise(v);
    const hint = box.querySelector(".hint b:last-of-type");
    updateCutLabel();
  };
  sync(f.cut, true);
  input.onchange = () => sync(parseTime(input.value), false);
  rng.oninput = () => sync(parseFloat(rng.value), false);
  $("#cutNow").onclick = () => { sync(currentTime(), false); seekTo(f.cut); };
  $$("#splitMode button").forEach((b) => b.onclick = () => {
    f.mode = b.dataset.v;
    $$("#splitMode button").forEach((x) => x.classList.toggle("on", x === b));
  });
  const fmt = $("#splitFmt"); fmt.value = f.format;
  fmt.onchange = () => { f.format = fmt.value; };
  bindOutDir(box, "split");
  $("#splitRun").onclick = () => {
    startJob("split", { input: App.video.path, time: f.cut, mode: f.mode, format: f.format, outDir: f.outDir || App.env.outDir },
      "剪成两段 @" + fmtPrecise(f.cut));
  };
}

function toolInsert(box) {
  const f = App.forms.insert;
  const dur = App.video.duration;
  if (f.at == null || f.at > dur) f.at = Math.min(dur, f.at || 0);
  box.innerHTML = '<div class="tool-grid">' +
    '<div class="card flat">' +
      '<div class="field"><label>要插入的视频</label>' +
        (f.insertInfo
          ? '<div class="pick-video" id="pickIns"><span style="font-size:1.4rem">🎬</span><div style="min-width:0"><div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(f.insertInfo.name) + '</div><div class="hint">' + fmtClock(f.insertInfo.duration) + " · " + (f.insertInfo.video ? f.insertInfo.video.width + "×" + f.insertInfo.video.height : "无视频轨") + "</div></div></div>"
          : '<div class="pick-video" id="pickIns"><span style="font-size:1.4rem">＋</span><span>点击选择要插入的视频</span></div>') +
      "</div>" +
      '<div class="field"><label>插入位置</label>' +
        '<div class="row"><input type="text" id="insTime" value="' + fmtPrecise(f.at) + '" style="font-family:var(--mono)">' +
        '<button class="btn sm" id="insNow">用当前位置</button></div>' +
        '<input type="range" id="insRange" min="0" max="' + dur + '" step="0.05" value="' + f.at + '">' +
        '<div class="hint">插入后会变成：前段 → 新片段 → 后段。输出统一为源视频的分辨率和帧率。</div>' +
      "</div>" +
    "</div>" +
    '<div class="card flat">' +
      outDirField("insert") +
      '<button class="btn primary" id="insRun" style="width:100%;margin-top:4px">开始插入</button>' +
      '<div class="hint" style="margin-top:10px">插入需要重编码整段视频，片段越长耗时越久（通常比原片时长的 1/3 更快）。</div>' +
    "</div></div>";

  $("#pickIns").onclick = async () => {
    const p = await picker({ mode: "file", filter: "video", start: App.paths.lastInsertDir || App.env.home, title: "选择要插入的视频" });
    if (!p) return;
    try {
      const info = await api("/api/probe?path=" + enc(p));
      f.insert = info.path; f.insertInfo = info;
      App.paths.lastInsertDir = info.dir;
      api("/api/paths", { method: "POST", body: { lastInsertDir: info.dir } }).catch(() => {});
      renderTool();
    } catch (e) { toast("读取失败: " + e.message, "err"); }
  };
  const input = $("#insTime"), rng = $("#insRange");
  const sync = (v, fromInput) => {
    v = Math.max(0, Math.min(dur - 0.01, v));
    f.at = v;
    rng.value = v; rng.style.setProperty("--p", (v / dur * 100) + "%");
    if (!fromInput) input.value = fmtPrecise(v);
  };
  sync(f.at, true);
  input.onchange = () => sync(parseTime(input.value), false);
  rng.oninput = () => sync(parseFloat(rng.value), false);
  $("#insNow").onclick = () => { sync(currentTime(), false); seekTo(f.at); };
  bindOutDir(box, "insert");
  $("#insRun").onclick = () => {
    if (!f.insert) return toast("请先选择要插入的视频", "err");
    startJob("insert", { input: App.video.path, insert: f.insert, time: f.at, outDir: f.outDir || App.env.outDir },
      "插入视频 @" + fmtPrecise(f.at));
  };
}

/* ---------------- 启动链 ---------------- */
const STEP_TYPES = { app: "程序", folder: "文件夹", url: "网址", cmd: "命令" };

function renderChains(box) {
  box.innerHTML = '<div class="row wrap" style="margin-bottom:16px">' +
    '<button class="btn primary" id="newChain">＋ 新建启动链</button>' +
    '<button class="btn" id="addFromMenu">从开始菜单添加…</button>' +
    '<div class="spacer"></div><span class="hint">按顺序启动，每一步都可以设置等待时间</span></div>' +
    '<div class="chain-grid" id="chainGrid"></div>';

  $("#newChain").onclick = () => chainEditor(null);
  $("#addFromMenu").onclick = async () => {
    const p = await picker({ mode: "file", extraTab: "开始菜单", start: App.env.home, title: "选择要加入的程序" });
    if (!p) return;
    chainEditor({ id: "", name: pathName(p), icon: "🚀", steps: [{ type: "app", target: p, args: "", delay: 0 }] });
  };

  const grid = $("#chainGrid");
  if (!App.chains.length) {
    grid.innerHTML = '<div class="card"><div class="empty" style="padding:40px"><div style="font-size:2rem">🚀</div>' +
      "<div>还没有启动链</div><div class=\"hint\">比如：「开工」= 打开 VS Code → 等 3 秒 → 打开项目文件夹 → 打开浏览器后台。<br>点上面的按钮创建第一条。</div></div></div>";
    return;
  }
  grid.innerHTML = App.chains.map((c, i) =>
    '<div class="card chain-card">' +
      '<div class="chain-top"><div class="chain-icon">' + esc(c.icon || "🚀") + "</div>" +
      '<div style="flex:1;min-width:0"><div class="chain-name">' + esc(c.name) + '</div><div class="chain-sub">' + (c.steps || []).length + " 个步骤</div></div>" +
      '<button class="btn sm icon" data-run="' + i + '" title="运行">▶</button></div>' +
      '<div class="step-list">' + (c.steps || []).slice(0, 5).map((s) =>
        '<div class="step-line"><span class="t">' + (STEP_TYPES[s.type] || "程序") + '</span><span class="p" title="' + esc(s.target) + '">' + esc(baseName(s.target)) +
        (s.delay ? " · 等 " + s.delay + "s" : "") + "</span></div>").join("") +
        ((c.steps || []).length > 5 ? '<div class="step-line"><span class="p">…还有 ' + ((c.steps || []).length - 5) + " 步</span></div>" : "") +
      "</div>" +
      '<div class="row" style="gap:6px"><button class="btn primary sm" data-run2="' + i + '">▶ 运行</button>' +
      '<button class="btn sm" data-edit="' + i + '">编辑</button><div class="spacer"></div>' +
      '<button class="btn sm danger" data-del="' + i + '">删除</button></div>' +
    "</div>").join("");

  $$("[data-run],[data-run2]", grid).forEach((b) => b.onclick = () => runChain(parseInt(b.dataset.run ?? b.dataset.run2)));
  $$("[data-edit]", grid).forEach((b) => b.onclick = () => chainEditor(App.chains[parseInt(b.dataset.edit)]));
  $$("[data-del]", grid).forEach((b) => b.onclick = async () => {
    const i = parseInt(b.dataset.del);
    if (!confirm("删除启动链「" + App.chains[i].name + "」？")) return;
    App.chains.splice(i, 1);
    await saveChains();
    renderChains($("#view"));
  });
}

const baseName = (p) => String(p || "").split(/[\\/]/).pop() || String(p || "");
const pathName = (p) => baseName(p).replace(/\.(lnk|exe)$/i, "");

async function saveChains() {
  try { await api("/api/chains", { method: "POST", body: { chains: App.chains } }); }
  catch (e) { toast("保存失败: " + e.message, "err"); }
}

async function runChain(i) {
  const c = App.chains[i];
  if (!c) return;
  await startJob("chain", { chainId: c.id }, "运行「" + c.name + "」");
  toast("正在运行「" + c.name + "」", "ok");
}

function chainEditor(chain) {
  const editing = !!(chain && chain.id);
  const c = chain ? JSON.parse(JSON.stringify(chain)) : { id: "", name: "", icon: "🚀", steps: [{ type: "app", target: "", args: "", delay: 0 }] };
  if (!c.steps || !c.steps.length) c.steps = [{ type: "app", target: "", args: "", delay: 0 }];

  const m = modal('<div class="field"><label>名称</label><div class="row">' +
    '<input type="text" id="chIcon" value="' + esc(c.icon || "🚀") + '" style="width:64px;text-align:center;font-size:1.1rem">' +
    '<input type="text" id="chName" value="' + esc(c.name) + '" placeholder="例如：开工、回家、写作模式"></div></div>' +
    '<div class="field"><label>步骤</label><div id="steps"></div>' +
    '<button class="btn sm" id="addStep" style="margin-top:8px">＋ 添加一步</button></div>', {
    title: editing ? "编辑启动链" : "新建启动链",
    footer: '<button class="btn" data-cancel>取消</button><button class="btn primary" id="chSave">保存</button>',
  });

  function drawSteps() {
    const wrap = $("#steps", m.root);
    wrap.innerHTML = c.steps.map((s, i) =>
      '<div class="card flat" style="padding:12px;margin-bottom:9px" data-i="' + i + '">' +
        '<div class="row" style="gap:8px;margin-bottom:8px">' +
          '<select data-f="type" style="width:96px">' + Object.keys(STEP_TYPES).map((k) => '<option value="' + k + '"' + (s.type === k ? " selected" : "") + ">" + STEP_TYPES[k] + "</option>").join("") + "</select>" +
          '<input type="text" data-f="target" value="' + esc(s.target) + '" placeholder="' + (s.type === "url" ? "https://…" : s.type === "cmd" ? "命令行" : "选择文件/文件夹") + '" style="flex:1;min-width:0;font-size:.76rem">' +
          (s.type === "app" || s.type === "folder" ? '<button class="btn sm" data-pick="' + i + '">选择</button>' : "") +
          '<button class="btn sm icon danger" data-rm="' + i + '">×</button>' +
        "</div>" +
        '<div class="row" style="gap:8px">' +
          '<span class="hint" style="flex:none">等待</span>' +
          '<input type="number" data-f="delay" value="' + (s.delay || 0) + '" min="0" step="0.5" style="width:82px">' +
          '<span class="hint">秒后执行这一步</span><div class="spacer"></div>' +
          '<button class="btn sm ghost" data-up="' + i + '">↑</button><button class="btn sm ghost" data-down="' + i + '">↓</button>' +
        "</div>" +
      "</div>").join("");
    $$("[data-f]", wrap).forEach((inp) => {
      inp.onchange = () => {
        const i = parseInt(inp.closest("[data-i]").dataset.i);
        const k = inp.dataset.f;
        c.steps[i][k] = k === "delay" ? parseFloat(inp.value) || 0 : inp.value;
        if (k === "type") drawSteps();
      };
    });
    $$("[data-rm]", wrap).forEach((b) => b.onclick = () => { c.steps.splice(parseInt(b.dataset.rm), 1); drawSteps(); });
    $$("[data-up]", wrap).forEach((b) => b.onclick = () => {
      const i = parseInt(b.dataset.up); if (i > 0) { const t = c.steps[i]; c.steps[i] = c.steps[i - 1]; c.steps[i - 1] = t; drawSteps(); }
    });
    $$("[data-down]", wrap).forEach((b) => b.onclick = () => {
      const i = parseInt(b.dataset.down); if (i < c.steps.length - 1) { const t = c.steps[i]; c.steps[i] = c.steps[i + 1]; c.steps[i + 1] = t; drawSteps(); }
    });
    $$("[data-pick]", wrap).forEach((b) => b.onclick = async () => {
      const i = parseInt(b.dataset.pick);
      const isDir = c.steps[i].type === "folder";
      const p = await picker({ mode: isDir ? "dir" : "file", start: App.env.home, title: isDir ? "选择文件夹" : "选择程序" });
      if (p) { c.steps[i].target = p; drawSteps(); }
    });
  }
  drawSteps();

  $("#addStep", m.root).onclick = () => { c.steps.push({ type: "app", target: "", args: "", delay: 1 }); drawSteps(); };
  $("[data-cancel]", m.root).onclick = m.close;
  $("#chSave", m.root).onclick = async () => {
    c.name = $("#chName", m.root).value.trim() || "未命名";
    c.icon = $("#chIcon", m.root).value.trim() || "🚀";
    c.steps = c.steps.filter((s) => (s.target || "").trim());
    if (!c.steps.length) return toast("至少要有一个有效步骤", "err");
    if (editing) {
      const idx = App.chains.findIndex((x) => x.id === c.id);
      if (idx >= 0) App.chains[idx] = c;
    } else {
      c.id = "c" + Date.now().toString(36);
      App.chains.push(c);
    }
    await saveChains();
    m.close();
    renderChains($("#view"));
    toast("已保存", "ok");
  };
}

/* ---------------- 便签 ---------------- */
let notesTimer = null;
function renderNotesLegacy(box) {
  box.innerHTML = '<div class="card" style="height:calc(100vh - 190px);display:flex;flex-direction:column">' +
    '<div class="card-title">快速记录<span class="sub" id="noteState">已保存</span></div>' +
    '<textarea class="notes-area" id="notesArea" placeholder="随手写点什么…（自动保存）"></textarea>' +
    '<div class="row" style="margin-top:10px"><span class="hint" id="noteCount"></span><div class="spacer"></div>' +
    '<button class="btn sm" id="noteClear">清空</button></div></div>';
  const ta = $("#notesArea");
  ta.value = App.notes || "";
  const updCount = () => { $("#noteCount").textContent = (ta.value.length || 0) + " 字"; };
  updCount();
  ta.oninput = () => {
    updCount();
    $("#noteState").textContent = "输入中…";
    clearTimeout(notesTimer);
    notesTimer = setTimeout(async () => {
      App.notes = ta.value;
      try { await api("/api/notes", { method: "POST", body: { text: ta.value } }); $("#noteState").textContent = "已保存"; }
      catch (e) { $("#noteState").textContent = "保存失败"; }
    }, 700);
  };
  $("#noteClear").onclick = async () => {
    if (!confirm("清空全部便签内容？")) return;
    ta.value = ""; updCount(); App.notes = "";
    await api("/api/notes", { method: "POST", body: { text: "" } });
  };
  ta.focus();
}

/* ---------------- 设置 ---------------- */
function renderSettings(box) {
  const u = App.ui;
  box.innerHTML = '<div class="settings-grid">' +
    '<div class="card"><h4 class="card-title">主题</h4><div class="theme-grid" id="themeGrid">' +
      THEMES.map((t) => '<div class="theme-card' + ((u.theme || "midnight") === t.id ? " on" : "") + '" data-theme="' + t.id + '">' +
        '<div class="theme-prev" style="background:' + t.bg + '"><i style="background:' + t.accent + '"></i><i style="background:' + t.panel + '"></i><i style="background:' + t.accent + ';opacity:.5"></i></div>' +
        '<div class="theme-name">' + t.name + "</div></div>").join("") +
      "</div>" +
      '<div class="field" style="margin-top:16px"><label>主色</label><div class="swatches" id="accents">' +
        ACCENTS.map((a) => '<div class="swatch' + (u.accent === a ? " on" : "") + '" data-a="' + a + '" style="background:' + a + '"></div>').join("") +
        '<input type="color" id="accCustom" value="' + esc(u.accent || "#7c8cff") + '" style="width:30px;height:26px;padding:0;border:none;background:none;cursor:pointer">' +
      "</div></div></div>" +

    '<div class="card"><h4 class="card-title">外观</h4>' +
      settingSlider("圆角", "radius", u.radius == null ? 16 : u.radius, 0, 26, 1, "px") +
      settingSlider("字号", "fontScale", u.fontScale || 1, 0.85, 1.25, 0.05, "×", true) +
      '<div class="setting-line"><div class="lbl">导航位置<small>侧边栏或顶部横条</small></div>' +
        '<div class="seg" id="navSeg"><button data-n="side" class="' + ((u.nav || "side") === "side" ? "on" : "") + '">侧边</button><button data-n="top" class="' + (u.nav === "top" ? "on" : "") + '">顶部</button></div></div>' +
      settingSwitch("毛玻璃质感", "glass", u.glass) +
      settingSwitch("背景光晕", "aurora", u.aurora) +
      settingSwitch("界面动画", "motion", u.motion) +
    "</div>" +

    '<div class="card"><h4 class="card-title">背景与输出</h4>' +
      '<div class="field"><label>自定义背景图</label><div class="path-box"><input type="text" id="bgPath" value="' + esc(u.bgImage || "") + '" placeholder="选择一张图片" readonly>' +
        '<button class="btn sm" id="bgPick">选择</button><button class="btn sm ghost" id="bgClear">清除</button></div></div>' +
      '<div class="field"><label>背景图不透明度</label><input type="range" id="bgDim" min="0.1" max="1" step="0.05" value="' + (u.wallpaperDim == null ? 0.55 : u.wallpaperDim) + '"></div>' +
      '<div class="field"><label>默认输出文件夹</label><div class="path-box"><input type="text" id="outDirMain" value="' + esc(App.env.outDir || "") + '" readonly>' +
        '<button class="btn sm" id="outDirPick">选择</button><button class="btn sm ghost" id="outDirOpen">打开</button></div></div>' +
    "</div>" +

    '<div class="card"><h4 class="card-title">启动与桌面</h4>' +
      '<div class="setting-line"><div class="lbl">开机自启动<small>登录 Windows 后自动开始运行</small></div>' +
        '<div class="switch" id="autoSwitch"></div></div>' +
      '<div class="hint" id="autoState" style="margin-top:10px">正在读取…</div>' +
      '<div class="hint" style="margin-top:8px">开机自启会指向本目录的 DailyKit.exe；启动后不弹主窗口，托盘图标可随时打开。</div>' +
    '</div>' +
    (window.personalSettingsHTML ? personalSettingsHTML() : "") +
    '<div class="card"><h4 class="card-title">高级</h4>' +
      '<div class="field"><label>自定义 CSS <span class="hint">（懂一点 CSS 的话，可以彻底改造界面）</span></label>' +
        '<textarea id="customCss" rows="7" style="font-family:var(--mono);font-size:.72rem" placeholder=".card { border-radius: 4px; }">' + esc(u.customCss || "") + "</textarea>" +
        '<div class="row"><button class="btn sm" id="cssApply">应用并保存</button><span class="hint">改动会立刻生效</span></div></div>' +
      '<div class="row wrap" style="gap:8px;margin-top:6px"><button class="btn sm" id="themeExport">导出主题</button>' +
        '<button class="btn sm" id="themeImportBtn">导入主题</button><input type="file" id="themeImport" accept=".json" style="display:none">' +
        '<button class="btn sm danger" id="resetUI">恢复默认外观</button></div>' +
      '<div class="hint" style="margin-top:14px">程序目录：' + esc(App.env.root || "") + "<br>ffmpeg：" + esc(App.env.ffmpegVersion || "未检测到") + "<br>Python：" + esc(App.env.python || "") + "</div>" +
    "</div>" +
    '<div class="card"><h4 class="card-title">💾 数据备份<span class="sub">换电脑 / 重装前先导一份</span></h4>' +
      '<div class="hint">导出会把 <b>data 文件夹</b>打成压缩包：日历、便签、分级表、统计图、流程、工程、导入的图片素材都在里面。</div>' +
      '<div class="row wrap" style="gap:8px;margin-top:12px">' +
        '<button class="btn primary" id="backupExport">导出全部数据</button>' +
        '<button class="btn" id="backupImport">从备份恢复</button>' +
      "</div>" +
      '<div class="hint" id="backupState" style="margin-top:10px">导出文件建议另存到 U 盘或网盘。</div>' +
    "</div>" +
    '<div class="card"><h4 class="card-title">ℹ 关于</h4>' +
      '<div class="setting-line"><div class="lbl">版本<small>点右边看更新了什么</small></div>' +
        '<button class="btn sm" id="aboutChangelog">v' + esc(App.version || "1.0.0") + " · 版本日志</button></div>" +
      '<div class="hint" style="margin-top:10px">日常工坊 DailyKit · 本机运行、不联网、不上传任何文件。<br>' +
      "构建日期：" + esc(App.buildDate || "-") + "</div>" +
    "</div>" +
    "</div>";

  const be = $("#backupExport");
  if (be) be.onclick = () => {
    const st = $("#backupState");
    if (st) st.textContent = "正在打包，稍等…";
    window.location.href = "/api/backup/export";
    setTimeout(() => { if (st) st.textContent = "已开始下载。建议另存到 U 盘或网盘。"; }, 1500);
  };
  const bi = $("#backupImport");
  if (bi) bi.onclick = () => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".zip";
    inp.onchange = async () => {
      const fl = inp.files && inp.files[0];
      if (!fl) return;
      if (!confirm("用这个备份覆盖当前数据？现在的数据会先自动复制一份到程序目录的 _backup_ 文件夹。")) return;
      const st = $("#backupState");
      if (st) st.textContent = "正在恢复…";
      try {
        const r = await fetch("/api/backup/import", {
          method: "POST",
          headers: { "Content-Type": "application/zip", "X-Filename": encodeURIComponent(fl.name) },
          body: fl,
        });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error || "恢复失败");
        toast("已恢复 " + j.files + " 个文件，正在刷新…", "ok");
        setTimeout(() => location.reload(), 900);
      } catch (e) {
        toast("恢复失败：" + e.message, "err");
        if (st) st.textContent = "恢复失败：" + e.message;
      }
    };
    inp.click();
  };
  const ac = $("#aboutChangelog");
  if (ac) ac.onclick = () => openChangelog(true);

  $$("#themeGrid .theme-card").forEach((c) => c.onclick = async () => {
    await saveUI({ theme: c.dataset.theme });
    $$("#themeGrid .theme-card").forEach((x) => x.classList.toggle("on", x === c));
  });
  $$("#accents .swatch").forEach((s) => s.onclick = async () => {
    await saveUI({ accent: s.dataset.a });
    $$("#accents .swatch").forEach((x) => x.classList.toggle("on", x === s));
  });
  $("#accCustom").oninput = (e) => saveUI({ accent: e.target.value });
  $$("#navSeg button").forEach((b) => b.onclick = async () => {
    await saveUI({ nav: b.dataset.n });
    $$("#navSeg button").forEach((x) => x.classList.toggle("on", x === b));
  });
  $$("[data-slider]").forEach((inp) => inp.oninput = () => {
    const key = inp.dataset.slider;
    const v = parseFloat(inp.value);
    saveUI({ [key]: v });
    const lab = $("#lab_" + key); if (lab) lab.textContent = key === "fontScale" ? v.toFixed(2) + "×" : v + "px";
  });
  $$("[data-switch]").forEach((s) => s.onclick = async () => {
    const key = s.dataset.switch;
    const next = !App.ui[key];
    await saveUI({ [key]: next });
    s.classList.toggle("on", next);
  });
  api("/api/autostart").then((a) => {
    const sw = $("#autoSwitch");
    if (!sw) return;
    sw.classList.toggle("on", !!a.on);
    $("#autoState").textContent = a.on ? "已设置开机自启动 · " + (a.target || "") : "未开启开机自启动";
    sw.onclick = async () => {
      const next = !sw.classList.contains("on");
      sw.classList.toggle("on", next);
      try {
        const r = await api("/api/autostart", { method: "POST", body: { on: next } });
        sw.classList.toggle("on", !!r.on);
        $("#autoState").textContent = r.on ? "已设置开机自启动 · " + (a.target || "") : "未开启开机自启动";
        if (!r.ok && r.error) { toast("设置失败: " + r.error, "err"); sw.classList.toggle("on", !next); }
        else toast(r.on ? "已开启开机自启动" : "已关闭开机自启动", "ok");
      } catch (e) { toast("设置失败: " + e.message, "err"); sw.classList.toggle("on", !next); }
    };
  }).catch(() => {});
  if (window.bindPersonalSettings) bindPersonalSettings(box);
  $("#bgPick").onclick = async () => {
    const p = await picker({ mode: "file", start: App.env.home, title: "选择背景图片" });
    if (!p) return;
    $("#bgPath").value = p;
    saveUI({ bgImage: p });
  };
  $("#bgClear").onclick = () => { $("#bgPath").value = ""; saveUI({ bgImage: "" }); };
  $("#bgDim").oninput = (e) => saveUI({ wallpaperDim: parseFloat(e.target.value) });
  $("#outDirPick").onclick = async () => {
    const p = await picker({ mode: "dir", start: App.env.outDir, title: "选择默认输出文件夹" });
    if (!p) return;
    $("#outDirMain").value = p;
    App.env.outDir = p;
    App.forms.volume.outDir = p; App.forms.split.outDir = p; App.forms.insert.outDir = p;
    await api("/api/paths", { method: "POST", body: { outDir: p } });
    toast("输出位置已更新", "ok");
  };
  $("#outDirOpen").onclick = () => api("/api/open", { method: "POST", body: { path: App.env.outDir } });
  $("#cssApply").onclick = async () => { await saveUI({ customCss: $("#customCss").value }); toast("样式已应用", "ok"); };
  $("#resetUI").onclick = async () => {
    if (!confirm("恢复默认外观设置？")) return;
    await saveUI({ theme: "midnight", accent: "#7c8cff", radius: 16, fontScale: 1, nav: "side", glass: true, aurora: true, motion: true, bgImage: "", customCss: "", wallpaperDim: 0.55 });
    renderSettings(box);
  };
  $("#themeExport").onclick = () => {
    const blob = new Blob([JSON.stringify(App.ui, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "dailykit-theme.json";
    a.click();
  };
  $("#themeImportBtn").onclick = () => $("#themeImport").click();
  $("#themeImport").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      await saveUI(obj);
      renderSettings(box);
      toast("主题已导入", "ok");
    } catch (err) { toast("导入失败: " + err.message, "err"); }
  };
}

function settingSlider(label, key, val, min, max, step, unit, isText) {
  return '<div class="setting-line"><div class="lbl">' + label + '</div>' +
    '<input type="range" data-slider="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" style="width:150px">' +
    '<span class="chip" id="lab_' + key + '" style="min-width:56px;justify-content:center">' +
    (isText ? Number(val).toFixed(2) + unit : val + unit) + "</span></div>";
}
function settingSwitch(label, key, on) {
  return '<div class="setting-line"><div class="lbl">' + label + "</div>" +
    '<div class="switch' + (on ? " on" : "") + '" data-switch="' + key + '"></div></div>';
}

/* ---------------- 全局快捷键 / 交互 ---------------- */
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const m = $("#modalRoot .modal-back");
    if (m) m.remove();
  }
  if (e.code === "Space" && App.view === "video" && App.video && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
    e.preventDefault();
    if (VID && VID.el) { VID.el.paused ? VID.el.play() : VID.el.pause(); }
  }
  if (e.key === "m" && App.video && VID && VID.el) setCut(VID.el.currentTime);
});

$("#quickTheme").onclick = async () => {
  const ids = THEMES.map((t) => t.id);
  const cur = ids.indexOf(App.ui.theme || "midnight");
  await saveUI({ theme: ids[(cur + 1) % ids.length] });
  toast("主题：" + THEMES[(cur + 1) % ids.length].name, "ok");
  if (App.view === "settings") renderSettings($("#view"));
};

/* 拖拽 / 粘贴 由 import.js 接管 */

boot();
