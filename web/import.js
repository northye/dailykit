/* ================== 拖拽 / 粘贴 导入文件 ================== */
const EXT_IMAGE = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;
const EXT_VIDEO = /\.(mp4|mkv|mov|avi|webm|flv|m4v|ts|wmv)$/i;
const EXT_AUDIO = /\.(mp3|wav|m4a|aac|flac|ogg|opus)$/i;
const EXT_FONT = /\.(ttf|otf|woff2?)$/i;

function importKindOf(name) {
  if (EXT_IMAGE.test(name)) return "image";
  if (EXT_VIDEO.test(name)) return "video";
  if (EXT_AUDIO.test(name)) return "audio";
  if (EXT_FONT.test(name)) return "font";
  return "";
}

function isWinPath(s) {
  return /^[A-Za-z]:[\\/]/.test(s) || /^\\\\[^\\]/.test(s);
}

function dropOverlay(show) {
  let el = document.getElementById("dropOverlay");
  if (!el) {
    el = document.createElement("div");
    el.id = "dropOverlay";
    el.innerHTML = '<div class="drop-inner"><div class="drop-icon">⬇</div><div>松开就能导入</div>' +
      '<div class="hint">图片 → 图片编辑器 · 视频 → 视频工坊 · 音频 → 时间轴</div></div>';
    document.body.appendChild(el);
  }
  el.classList.toggle("on", !!show);
}

function humanSize(n) {
  if (!n) return "";
  const u = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return n.toFixed(i > 1 ? 1 : 0) + " " + u[i];
}

async function uploadOne(file) {
  const r = await fetch("/api/upload?kind=drop&name=" + enc(file.name), {
    method: "POST",
    headers: { "X-Filename": enc(file.name), "Content-Type": "application/octet-stream" },
    body: file,
  });
  const j = await r.json().catch(() => ({ error: "上传失败" }));
  if (!r.ok || j.error) throw new Error(j.error || ("HTTP " + r.status));
  return j.path;
}

async function handleDroppedFiles(files) {
  const list = Array.from(files || []);
  if (!list.length) return;
  for (const f of list) {
    const kind = importKindOf(f.name);
    if (!kind) { toast("「" + f.name + "」不是支持的格式", "err"); continue; }
    if (f.size > 1500 * 1024 * 1024) {
      toast("「" + f.name + "」太大（" + humanSize(f.size) + "），请用「选择文件」", "err");
      continue;
    }
    const big = f.size > 120 * 1024 * 1024;
    toast("正在导入 " + f.name + (big ? "（" + humanSize(f.size) + "，稍等）" : "") + "…");
    try {
      const path = await uploadOne(f);
      await dispatchImport(path, f.name, kind);
    } catch (e) {
      toast("导入失败：" + e.message, "err");
    }
  }
}

async function importFromPath(raw) {
  const path = String(raw || "").trim().replace(/^"|"$/g, "");
  if (!isWinPath(path)) return false;
  try {
    const st = await api("/api/fs/stat?path=" + enc(path));
    if (!st.exists) { toast("这个路径不存在", "err"); return false; }
    if (!st.isFile) { toast("请粘贴文件，不是文件夹", "err"); return false; }
    const kind = importKindOf(st.name);
    if (!kind) { toast("不支持的格式：" + st.name.split(".").pop(), "err"); return false; }
    await dispatchImport(st.path, st.name, kind);
    return true;
  } catch (e) {
    toast("读取失败：" + e.message, "err");
    return false;
  }
}

async function dispatchImport(path, name, kind) {
  if (kind === "image") {
    if (App.view === "data" && typeof DATA_V !== "undefined" && DATA_V.tab === "tiers" &&
        typeof tierAddFromPath === "function") {
      await tierAddFromPath(path, name.replace(/\.[^.]+$/, ""));
      toast("已放进「待分类」：" + name, "ok");
      return;
    }
    if (App.view !== "paint") go("paint");
    await new Promise((r) => setTimeout(r, 60));
    if (window.paintOpenImage) await paintOpenImage(path, true);
    toast("已打开：" + name + "（可继续编辑）", "ok");
  } else if (kind === "video") {
    if (App.video && App.tool === "timeline" && window.TL) {
      try {
        const info = await api("/api/probe?path=" + enc(path));
        TL.videos.push({ id: "v" + Date.now().toString(36), path: info.path, name: info.name, dur: info.duration });
        if (App.view === "video" && App.tool === "timeline") renderTool();
        toast("已拼接进时间轴：" + info.name, "ok");
        return;
      } catch (e) { /* 失败就按普通视频打开 */ }
    }
    if (App.view !== "video") go("video");
    await loadVideo(path);
    toast("已载入视频：" + name, "ok");
  } else if (kind === "audio") {
    if (App.video && window.TL) {
      if (App.tool !== "timeline") { App.tool = "timeline"; renderVideo($("#view")); }
      TL.audios.push({ path: path, name: name, at: +(typeof tlCurrent === "function" ? tlCurrent() : 0).toFixed(1), volume: 1 });
      renderTool();
      toast("已加到时间轴配乐：" + name, "ok");
    } else {
      toast("先在一个视频里打开时间轴，再拖音频进来", "err");
    }
  } else if (kind === "font") {
    await saveUI({ fontPath: path });
    toast("界面字体已换成：" + name, "ok");
  }
}

/* ---- 拖拽 ---- */
let dragDepth = 0;
function hasFiles(e) {
  const t = e.dataTransfer && e.dataTransfer.types;
  return t && Array.prototype.indexOf.call(t, "Files") >= 0;
}

window.addEventListener("dragenter", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  dropOverlay(true);
});
window.addEventListener("dragover", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
});
window.addEventListener("dragleave", (e) => {
  if (!hasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) dropOverlay(false);
});
window.addEventListener("drop", async (e) => {
  dragDepth = 0;
  dropOverlay(false);
  if (!hasFiles(e)) return;
  if (e.defaultPrevented) return;          // 已被分级表等区域处理
  e.preventDefault();
  const files = e.dataTransfer.files;
  // 拖到画布上：图片当作贴图
  const onStage = e.target && e.target.closest && e.target.closest(".paint-stage");
  if (onStage && files.length === 1 && importKindOf(files[0].name) === "image" && window.PAINT && PAINT.src) {
    toast("正在添加贴图…");
    try {
      const path = await uploadOne(files[0]);
      if (typeof paintStickerFromPath === "function") paintStickerFromPath(path);
    } catch (err) { toast("贴图失败：" + err.message, "err"); }
    return;
  }
  handleDroppedFiles(files);
});

/* ---- 粘贴 ---- */
document.addEventListener("paste", (e) => {
  const el = e.target;
  const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
  const cd = e.clipboardData;
  if (!cd) return;
  const files = Array.prototype.slice.call(cd.files || []);
  if (files.length) {
    if (typing) return;
    e.preventDefault();
    handleDroppedFiles(files);
    return;
  }
  if (typing) return;
  const text = (cd.getData("text/plain") || "").trim();
  if (isWinPath(text)) {
    e.preventDefault();
    importFromPath(text);
  }
});
