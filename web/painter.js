/* ================== 图片编辑器：画笔 / 形状 / 抠图 / 贴图 / 撤销 / 自动存档 ================== */
const PAINT = {
  img: null, src: "", name: "", w: 0, h: 0,
  ops: [], redo: [], tool: "brush", color: "#ff3b6b", size: 8,
  lassoMode: "cut", drawing: null, drag: null, activeSticker: -1,
  projectId: null, loaded: false, saveTimer: null, cache: {}, zoom: 1,
};

const PAINT_TOOLS = [
  ["brush", "🖌", "画笔"], ["eraser", "🧽", "橡皮"], ["rect", "▭", "方框"],
  ["ellipse", "◯", "圆圈"], ["arrow", "↗", "箭头"], ["line", "／", "直线"],
  ["lasso", "✂", "抠图"], ["sticker", "🖼", "贴图"],
];

function renderPaint(box) {
  if (!PAINT.src) {
    box.innerHTML =
      '<div class="dropzone" id="paintDrop">' +
        '<div class="dz-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M3.5 17.5l5-5 3.5 3.5 3-3 5.5 5.5"/></svg></div>' +
        '<h3>选一张图片开始编辑</h3>' +
        '<p>画笔、形状、抠图去背景、贴图合成，导出透明 PNG</p>' +
        '<p style="font-size:.72rem">也可以直接把图片<b>拖进窗口</b>，或按 <b>Ctrl+V</b> 粘贴</p>' +
        '<button class="btn primary" id="paintPick">选择图片</button>' +
      '</div>' +
      '<div class="card flat" style="margin-top:16px"><h4 class="card-title">能做什么</h4>' +
        '<div class="tool-grid">' +
          '<div class="hint"><b style="color:var(--text)">🖌 画笔 / 🧽 橡皮</b><br>自由涂画和擦除，粗细可调；擦掉的地方是透明背景。</div>' +
          '<div class="hint"><b style="color:var(--text)">▭ ◯ ↗</b><br>方框、圆圈、箭头、直线，拖一下就出来。</div>' +
          '<div class="hint"><b style="color:var(--text)">✂ 抠图</b><br>用鼠标圈一块，选「删除选区内」就把背景抠成透明。</div>' +
          '<div class="hint"><b style="color:var(--text)">🖼 贴图</b><br>导入另一张图叠上去，拖动位置、调大小。</div>' +
        '</div>' +
        '<div class="hint" style="margin-top:12px">编辑会自动保存，下次打开自动恢复上次的进度。</div>' +
      '</div>';
    $("#paintDrop").onclick = paintPick;
    $("#paintPick").onclick = (e) => { e.stopPropagation(); paintPick(); };
    if (!PAINT.loaded) {
      PAINT.loaded = true;
      if (!window.__paintFromParam) paintRestoreLast(true);
    }
    return;
  }

  const sb = PAINT.activeSticker >= 0 ? PAINT.ops[PAINT.activeSticker] : null;
  box.innerHTML =
    '<div class="paint-layout">' +
      '<div class="painter-main">' +
        '<div class="paint-tools">' +
          PAINT_TOOLS.map((t) => '<button class="ptool' + (PAINT.tool === t[0] ? " on" : "") + '" data-tool="' + t[0] + '" title="' + t[2] + '">' +
            '<span>' + t[1] + '</span><em>' + t[2] + '</em></button>').join("") +
        '</div>' +
        '<div class="paint-bar">' +
          '<span class="hint">颜色</span><input type="color" id="paintColor" value="' + PAINT.color + '">' +
          '<span class="hint">粗细</span><input type="range" id="paintSize" min="1" max="80" value="' + PAINT.size + '" style="width:120px">' +
          '<b class="tl-time" id="paintSizeVal">' + PAINT.size + 'px</b>' +
          '<div class="spacer"></div>' +
          '<button class="btn sm" id="paintUndo">↶ 撤销</button>' +
          '<button class="btn sm" id="paintRedo">↷ 重做</button>' +
          '<button class="btn sm" id="paintOpenProj">打开…</button>' +
        '<button class="btn sm ghost" id="paintNew">换图片</button>' +
          '<button class="btn sm primary" id="paintExport">导出 PNG</button>' +
        '</div>' +
        '<div class="paint-stage"><canvas id="paintCanvas"></canvas></div>' +
      '</div>' +
      '<aside class="paint-side">' +
        '<div class="card flat">' +
          '<h4 class="card-title">当前图片<span class="sub" id="paintInfo">' + PAINT.w + "×" + PAINT.h + '</span></h4>' +
          '<div class="hint" style="word-break:break-all">' + esc(PAINT.name) + '</div>' +
          '<div class="hint" style="margin-top:8px" id="paintSaveHint">自动保存已开启</div>' +
        '</div>' +
        '<div class="card flat" id="paintToolCard"></div>' +
        '<div class="card flat">' +
          '<h4 class="card-title">操作</h4>' +
          '<button class="btn sm" id="paintReset" style="width:100%">清空所有编辑</button>' +
          '<div class="hint" style="margin-top:10px">撤销：Ctrl+Z · 重做：Ctrl+Y</div>' +
        '</div>' +
      '</aside>' +
    '</div>';

  $$(".ptool", box).forEach((b) => b.onclick = () => {
    PAINT.tool = b.dataset.tool;
    $$(".ptool", box).forEach((x) => x.classList.toggle("on", x === b));
    paintToolCard();
  });
  $("#paintColor").oninput = (e) => { PAINT.color = e.target.value; };
  $("#paintSize").oninput = (e) => {
    PAINT.size = parseInt(e.target.value, 10);
    $("#paintSizeVal").textContent = PAINT.size + "px";
    paintToolCard();
  };
  $("#paintUndo").onclick = paintUndo;
  $("#paintRedo").onclick = paintRedo;
  $("#paintNew").onclick = paintPick;
  $("#paintExport").onclick = paintExport;
  const po = $("#paintOpenProj");
  if (po) po.onclick = () => {
    if (typeof libPick !== "function") return;
    libPick({ kind: "image", title: "打开图片工程", emptyHint: "还没有保存过图片工程", onPick: async (doc) => {
      const d = doc.data || {};
      if (!d.src) return toast("这个工程没有图片", "err");
      PAINT.projectId = doc.id;
      await paintOpenImage(d.src, false);
      PAINT.ops = d.ops || [];
      if (d.w) { PAINT.w = d.w; PAINT.h = d.h; }
      renderPaint($("#view"));
      paintRender();
      toast("已打开：" + doc.name, "ok");
    } });
  };
  $("#paintReset").onclick = () => {
    if (!confirm("清空所有画笔/形状/贴图（原图保留）？")) return;
    PAINT.ops = []; PAINT.redo = []; PAINT.activeSticker = -1;
    paintRender(); paintSave();
  };

  paintSyncCanvas();
  paintBindPointer();
  paintToolCard();
  paintRender();
}

function paintToolCard() {
  const box = $("#paintToolCard");
  if (!box) return;
  if (PAINT.tool === "lasso") {
    box.innerHTML = '<h4 class="card-title">抠图</h4>' +
      '<div class="seg block" id="lassoMode">' +
        '<button data-m="cut" class="' + (PAINT.lassoMode === "cut" ? "on" : "") + '">删除选区内</button>' +
        '<button data-m="keep" class="' + (PAINT.lassoMode === "keep" ? "on" : "") + '">只保留选区内</button>' +
      '</div>' +
      '<div class="hint" style="margin-top:10px">用鼠标圈一圈（松手自动闭合）。<br>「删除选区内」→ 背景变透明；「只保留选区内」→ 裁出选区。</div>';
    $$("#lassoMode button").forEach((b) => b.onclick = () => {
      PAINT.lassoMode = b.dataset.m;
      $$("#lassoMode button").forEach((x) => x.classList.toggle("on", x === b));
    });
  } else if (PAINT.tool === "sticker") {
    const st = PAINT.activeSticker >= 0 ? PAINT.ops[PAINT.activeSticker] : null;
    box.innerHTML = '<h4 class="card-title">贴图</h4>' +
      '<button class="btn sm primary" id="stickerAdd" style="width:100%">＋ 导入一张图片</button>' +
      (st ? '<div class="field" style="margin-top:12px"><label>大小</label>' +
        '<input type="range" id="stickerScale" min="10" max="300" value="100"></div>' +
        '<div class="hint">在画布上拖动可以移动这张贴图。</div>' : '<div class="hint" style="margin-top:10px">导入后可以直接拖动位置。</div>');
    const add = $("#stickerAdd");
    if (add) add.onclick = paintAddSticker;
    const sc = $("#stickerScale");
    if (sc && st) sc.oninput = () => {
      const k = parseInt(sc.value, 10) / 100;
      st.w = st.baseW * k;
      st.h = st.baseH * k;
      paintRender();
    };
    if (sc) sc.onchange = () => paintSave();
  } else {
    box.innerHTML = '<h4 class="card-title">' + (PAINT_TOOLS.find((t) => t[0] === PAINT.tool) || ["", "", ""])[2] + '</h4>' +
      '<div class="hint">' + ({
        brush: "按住左键涂画。",
        eraser: "按住左键擦除，擦掉的地方会变成透明。",
        rect: "按住拖动画一个方框。",
        ellipse: "按住拖动画一个圆圈。",
        arrow: "按住从起点拖到终点，箭头会指向终点。",
        line: "按住拖一条直线。",
      }[PAINT.tool] || "") + '</div>';
  }
}

function paintPick() {
  picker({ mode: "file", filter: "image", start: App.paths.lastImgDir || App.env.home, title: "选择图片" }).then(async (p) => {
    if (!p) return;
    App.paths.lastImgDir = p.replace(/[\\/][^\\/]*$/, "");
    api("/api/paths", { method: "POST", body: { lastImgDir: App.paths.lastImgDir } }).catch(() => {});
    await paintOpenImage(p, true);
  });
}

async function paintOpenImage(path, reset) {
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => {
      let w = im.naturalWidth, h = im.naturalHeight;
      const MAX = 2600;
      if (Math.max(w, h) > MAX) {
        const k = MAX / Math.max(w, h);
        w = Math.round(w * k); h = Math.round(h * k);
      }
      PAINT.img = im;
      PAINT.src = path;
      PAINT.name = path.split(/[\\/]/).pop();
      PAINT.w = w; PAINT.h = h;
      if (reset) { PAINT.ops = []; PAINT.redo = []; PAINT.activeSticker = -1; PAINT.projectId = null; }
      renderPaint($("#view"));
      paintSave();
      resolve(true);
    };
    im.onerror = () => { toast("图片打不开：" + path, "err"); resolve(false); };
    im.src = "/api/media?path=" + enc(path);
  });
}

function paintSyncCanvas() {
  const cv = $("#paintCanvas");
  if (!cv) return;
  cv.width = PAINT.w;
  cv.height = PAINT.h;
  const maxW = Math.min(1100, window.innerWidth - 460);
  const maxH = Math.max(360, window.innerHeight - 330);
  const k = Math.min(maxW / PAINT.w, maxH / PAINT.h, 1);
  cv.style.width = Math.round(PAINT.w * k) + "px";
  cv.style.height = Math.round(PAINT.h * k) + "px";
}

function paintPoint(e) {
  const cv = $("#paintCanvas");
  const r = cv.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (cv.width / r.width),
    y: (e.clientY - r.top) * (cv.height / r.height),
  };
}

function paintBindPointer() {
  const cv = $("#paintCanvas");
  if (!cv) return;
  cv.onpointerdown = (e) => {
    cv.setPointerCapture(e.pointerId);
    const p = paintPoint(e);
    if (PAINT.tool === "sticker") {
      for (let i = PAINT.ops.length - 1; i >= 0; i--) {
        const op = PAINT.ops[i];
        if (op.type !== "img") continue;
        if (p.x >= op.x && p.x <= op.x + op.w && p.y >= op.y && p.y <= op.y + op.h) {
          PAINT.activeSticker = i;
          PAINT.drag = { dx: p.x - op.x, dy: p.y - op.y };
          paintToolCard();
          return;
        }
      }
      return;
    }
    if (PAINT.tool === "brush" || PAINT.tool === "eraser" || PAINT.tool === "lasso") {
      PAINT.drawing = {
        type: PAINT.tool === "lasso" ? "lasso" : (PAINT.tool === "eraser" ? "eraser" : "brush"),
        pts: [[p.x, p.y]], color: PAINT.color, size: PAINT.size, mode: PAINT.lassoMode,
      };
    } else {
      PAINT.drawing = { type: PAINT.tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y, color: PAINT.color, size: PAINT.size };
    }
    paintRender();
  };
  cv.onpointermove = (e) => {
    const p = paintPoint(e);
    if (PAINT.drag && PAINT.activeSticker >= 0) {
      const op = PAINT.ops[PAINT.activeSticker];
      op.x = p.x - PAINT.drag.dx;
      op.y = p.y - PAINT.drag.dy;
      paintRender();
      return;
    }
    if (!PAINT.drawing) return;
    if (PAINT.drawing.pts) PAINT.drawing.pts.push([p.x, p.y]);
    else { PAINT.drawing.x2 = p.x; PAINT.drawing.y2 = p.y; }
    paintRender();
  };
  cv.onpointerup = () => {
    if (PAINT.drag) { PAINT.drag = null; paintSave(); return; }
    const op = PAINT.drawing;
    PAINT.drawing = null;
    if (!op) return;
    if (op.pts && op.pts.length < 2) { paintRender(); return; }
    if (!op.pts && Math.hypot(op.x2 - op.x1, op.y2 - op.y1) < 3) { paintRender(); return; }
    PAINT.ops.push(op);
    PAINT.redo = [];
    paintRender();
    paintSave();
  };
}

function paintRender() {
  const cv = $("#paintCanvas");
  if (!cv) return;
  const ctx = cv.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (PAINT.img) ctx.drawImage(PAINT.img, 0, 0, cv.width, cv.height);
  PAINT.ops.forEach((op) => paintApply(ctx, op));
  if (PAINT.drawing) paintApply(ctx, PAINT.drawing, true);
}

function paintApply(ctx, op, preview) {
  ctx.save();
  if (op.type === "brush" || op.type === "eraser") {
    ctx.globalCompositeOperation = op.type === "eraser" ? "destination-out" : "source-over";
    ctx.strokeStyle = op.type === "eraser" ? "rgba(0,0,0,1)" : op.color;
    ctx.lineWidth = op.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    op.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
  } else if (op.type === "rect" || op.type === "ellipse") {
    ctx.strokeStyle = op.color;
    ctx.lineWidth = op.size;
    const x = Math.min(op.x1, op.x2), y = Math.min(op.y1, op.y2);
    const w = Math.abs(op.x2 - op.x1), h = Math.abs(op.y2 - op.y1);
    ctx.beginPath();
    if (op.type === "rect") ctx.rect(x, y, w, h);
    else ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (op.type === "line" || op.type === "arrow") {
    ctx.strokeStyle = op.color;
    ctx.lineWidth = op.size;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(op.x1, op.y1);
    ctx.lineTo(op.x2, op.y2);
    ctx.stroke();
    if (op.type === "arrow") {
      const ang = Math.atan2(op.y2 - op.y1, op.x2 - op.x1);
      const len = Math.max(10, op.size * 3.2);
      ctx.beginPath();
      ctx.moveTo(op.x2, op.y2);
      ctx.lineTo(op.x2 - len * Math.cos(ang - 0.42), op.y2 - len * Math.sin(ang - 0.42));
      ctx.moveTo(op.x2, op.y2);
      ctx.lineTo(op.x2 - len * Math.cos(ang + 0.42), op.y2 - len * Math.sin(ang + 0.42));
      ctx.stroke();
    }
  } else if (op.type === "lasso") {
    ctx.beginPath();
    op.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    if (preview) {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.globalCompositeOperation = op.mode === "keep" ? "destination-in" : "destination-out";
      ctx.fillStyle = "#000";
      ctx.fill();
    }
  } else if (op.type === "img") {
    const im = paintCache(op.src);
    if (im) ctx.drawImage(im, op.x, op.y, op.w, op.h);
  }
  ctx.restore();
}

function paintCache(src) {
  if (PAINT.cache[src]) return PAINT.cache[src].complete && PAINT.cache[src].naturalWidth ? PAINT.cache[src] : null;
  const im = new Image();
  im.onload = () => paintRender();
  im.src = "/api/media?path=" + enc(src);
  PAINT.cache[src] = im;
  return null;
}

function paintUndo() {
  if (!PAINT.ops.length) return;
  PAINT.redo.push(PAINT.ops.pop());
  PAINT.activeSticker = -1;
  paintRender(); paintSave();
}

function paintRedo() {
  if (!PAINT.redo.length) return;
  PAINT.ops.push(PAINT.redo.pop());
  paintRender(); paintSave();
}

function paintExport() {
  const cv = $("#paintCanvas");
  if (!cv) return;
  cv.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (PAINT.name.replace(/\.[^.]+$/, "") || "image") + "_edited.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("已导出透明 PNG", "ok");
  }, "image/png");
}

async function paintAddSticker() {
  const p = await picker({ mode: "file", filter: "image", start: App.paths.lastImgDir || App.env.home, title: "选择要贴上去的图片" });
  if (!p) return;
  paintStickerFromPath(p);
}

function paintStickerFromPath(p) {
  const im = new Image();
  im.onload = () => {
    const maxSide = Math.min(PAINT.w, PAINT.h) * 0.45;
    const k = Math.min(maxSide / im.naturalWidth, maxSide / im.naturalHeight, 1);
    const w = im.naturalWidth * k, h = im.naturalHeight * k;
    const op = { type: "img", src: p, x: (PAINT.w - w) / 2, y: (PAINT.h - h) / 2, w: w, h: h, baseW: w, baseH: h };
    PAINT.ops.push(op);
    PAINT.activeSticker = PAINT.ops.length - 1;
    PAINT.tool = "sticker";
    PAINT.cache[p] = im;
    paintRender();
    paintToolCard();
    paintSave();
  };
  im.onerror = () => toast("贴图打不开", "err");
  im.src = "/api/media?path=" + enc(p);
}

function paintSave() {
  if (!PAINT.src) return;
  clearTimeout(PAINT.saveTimer);
  const hint = $("#paintSaveHint");
  if (hint) hint.textContent = "保存中…";
  PAINT.saveTimer = setTimeout(async () => {
    try {
      const r = await api("/api/projects", { method: "POST", body: {
        id: PAINT.projectId, name: "图片编辑 · " + PAINT.name, kind: "image",
        data: { src: PAINT.src, name: PAINT.name, w: PAINT.w, h: PAINT.h, ops: PAINT.ops },
        summary: PAINT.ops.length + " 步编辑",
      } });
      PAINT.projectId = r.id;
      const h = $("#paintSaveHint");
      if (h) h.textContent = "已自动保存 " + new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    } catch (e) {
      const h = $("#paintSaveHint");
      if (h) h.textContent = "保存失败：" + e.message;
    }
  }, 700);
}

async function paintRestoreLast(silent) {
  try {
    const list = (await api("/api/projects?kind=image")).projects;
    if (!list.length) return false;
    const doc = await api("/api/project?id=" + list[0].id);
    const d = doc.data || {};
    if (!d.src) return false;
    PAINT.projectId = doc.id;
    await paintOpenImage(d.src, false);
    PAINT.ops = d.ops || [];
    if (d.w) { PAINT.w = d.w; PAINT.h = d.h; }
    renderPaint($("#view"));
    paintRender();
    if (!silent) toast("已恢复上次的编辑", "ok");
    else toast("已恢复上次编辑的图片", "");
    return true;
  } catch (e) { return false; }
}
