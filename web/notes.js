/* ================== 便签：富文本 + 插图 + 画笔 + 导出 ================== */
const NOTE = {
  list: [],
  curId: null,
  cur: null,
  groupFilter: "",
  sel: [],
  multi: false,
  timer: null,
  pen: { on: false, color: "#ff5d5f", width: 3, drawing: false, last: null },
  strokes: [],
  skip: false,
};

const NOTE_BGS = [
  { id: "paper", name: "纸白", v: "#fffdf7", t: "#2b2b33" },
  { id: "warm", name: "米黄", v: "#fbf1d8", t: "#3a3020" },
  { id: "night", name: "夜黑", v: "#1b1f2a", t: "#e8ecf6" },
];

async function renderNotes(box) {
  box.innerHTML =
    '<div class="notes-wrap">' +
      '<aside class="notes-side">' +
        '<div class="notes-head">' +
          '<button class="btn sm primary" id="noteNew">＋ 新建</button>' +
          '<button class="btn sm" id="noteMulti">' + (NOTE.multi ? "✓ 多选中" : "☑ 多选") + '</button>' +
        '</div>' +
        '<div class="notes-bar" id="noteBar"></div>' +
        '<div class="notes-list" id="notesList"></div>' +
      '</aside>' +
      '<section class="notes-main" id="notesMain"></section>' +
    '</div>';
  await noteLoadList();
  notePaintList();
  noteOpenOrBlank();
}

async function noteLoadList() {
  try {
    const r = await api("/api/projects?kind=note");
    NOTE.list = r.projects || [];
  } catch (e) { NOTE.list = []; }
}

function notePaintList() {
  const box = $("#notesList");
  const bar = $("#noteBar");
  if (!box) return;
  const groups = Array.from(new Set(NOTE.list.map((p) => p.group).filter(Boolean)));
  if (bar) {
    if (NOTE.multi && NOTE.sel.length) {
      bar.innerHTML = '<span class="nb-count">已选 ' + NOTE.sel.length + '</span>' +
        '<button class="btn sm" id="noteGroup">归到组…</button>' +
        '<button class="btn sm danger" id="noteDel">删除</button>' +
        '<button class="btn sm ghost" id="noteSelAll">全选</button>';
      const b1 = $("#noteDel"), b2 = $("#noteGroup"), b3 = $("#noteSelAll");
      if (b3) b3.onclick = () => {
        NOTE.sel = NOTE.sel.length === NOTE.list.length ? [] : NOTE.list.map((p) => p.id);
        notePaintList();
      };
      if (b2) b2.onclick = noteAssignGroup;
      if (b1) b1.onclick = async () => {
        if (!confirm("删除选中的 " + NOTE.sel.length + " 个便签？删了就找不回来了")) return;
        try {
          await api("/api/projects/delete", { method: "POST", body: { ids: NOTE.sel } });
          if (NOTE.sel.indexOf(NOTE.curId) >= 0) { NOTE.curId = null; NOTE.cur = null; }
          NOTE.sel = [];
          await noteLoadList();
          notePaintList();
          noteOpenOrBlank();
          toast("已删除", "ok");
        } catch (e) { toast("删除失败：" + e.message, "err"); }
      };
    } else {
      bar.innerHTML = groups.length
        ? '<div class="note-groups"><button class="ng' + (!NOTE.groupFilter ? " on" : "") + '" data-g="">全部</button>' +
          groups.map((g) => '<button class="ng' + (NOTE.groupFilter === g ? " on" : "") + '" data-g="' + esc(g) + '">' + esc(g) + '</button>').join("") +
          '</div>'
        : "";
      $$(".ng", bar).forEach((b) => b.onclick = () => {
        NOTE.groupFilter = b.dataset.g;
        notePaintList();
      });
    }
  }

  const items = NOTE.list.filter((p) => !NOTE.groupFilter || p.group === NOTE.groupFilter);
  if (!items.length) {
    box.innerHTML = '<div class="hint" style="padding:14px">还没有便签，点「新建」写一张</div>';
    return;
  }
  box.innerHTML = items.map((p) => {
    const on = p.id === NOTE.curId;
    const checked = NOTE.sel.indexOf(p.id) >= 0;
    return '<div class="note-item' + (on ? " on" : "") + '" data-id="' + p.id + '">' +
      (NOTE.multi ? '<input type="checkbox" class="ni-ck"' + (checked ? " checked" : "") + ' data-cid="' + p.id + '">' : "") +
      '<div class="ni-body"><div class="ni-name">' + esc(p.name || "未命名") + '</div>' +
      '<div class="ni-sub">' + (p.group ? '<span class="ni-g">' + esc(p.group) + '</span>' : "") +
      new Date((p.updatedAt || 0) * 1000).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) +
      "</div></div></div>";
  }).join("");

  $$(".note-item", box).forEach((el) => el.onclick = (e) => {
    if (e.target.classList.contains("ni-ck")) return;
    if (NOTE.multi) {
      const id = el.dataset.id;
      const i = NOTE.sel.indexOf(id);
      if (i >= 0) NOTE.sel.splice(i, 1); else NOTE.sel.push(id);
      notePaintList();
      return;
    }
    noteOpen(el.dataset.id);
  });
  $$(".ni-ck", box).forEach((ck) => ck.onchange = () => {
    const id = ck.dataset.cid;
    const i = NOTE.sel.indexOf(id);
    if (ck.checked && i < 0) NOTE.sel.push(id);
    if (!ck.checked && i >= 0) NOTE.sel.splice(i, 1);
    notePaintList();
  });
}

async function noteAssignGroup() {
  const name = prompt("组名（留空就是取消分组）", NOTE.list.find((p) => p.id === NOTE.sel[0])?.group || "");
  if (name === null) return;
  try {
    await api("/api/projects/group", { method: "POST", body: { ids: NOTE.sel, group: name.trim() } });
    await noteLoadList();
    NOTE.sel = [];
    NOTE.multi = false;
    notePaintList();
    toast(name.trim() ? "已归到「" + name.trim() + "」" : "已取消分组", "ok");
  } catch (e) { toast("操作失败：" + e.message, "err"); }
}

async function noteOpenOrBlank() {
  if (NOTE.list.length && !NOTE.curId) {
    await noteOpen(NOTE.list[0].id);
    return;
  }
  if (!NOTE.list.length) noteBlank();
}

async function noteOpen(id) {
  clearTimeout(NOTE.timer);
  try {
    const doc = await api("/api/project?id=" + id);
    NOTE.curId = id;
    NOTE.cur = Object.assign({ name: "未命名", html: "", strokes: [], bg: "#fffdf7" }, doc.data || {});
    NOTE.strokes = (NOTE.cur.strokes || []).slice();
    notePaintEditor();
    notePaintList();
  } catch (e) { toast("打开失败：" + e.message, "err"); }
}

function noteBlank() {
  clearTimeout(NOTE.timer);
  NOTE.curId = null;
  NOTE.cur = { name: "新便签", html: "", strokes: [], bg: "#fffdf7" };
  NOTE.strokes = [];
  notePaintEditor();
}

function notePaintEditor() {
  const main = $("#notesMain");
  if (!main || !NOTE.cur) return;
  const n = NOTE.cur;
  main.innerHTML =
    '<div class="note-card-wrap">' +
      '<div class="note-toolbar">' +
        '<button class="nt-btn" data-cmd="bold" title="加粗"><b>B</b></button>' +
        '<button class="nt-btn" data-cmd="italic" title="斜体"><i>I</i></button>' +
        '<button class="nt-btn" data-cmd="underline" title="下划线"><u>U</u></button>' +
        '<span class="nt-sep"></span>' +
        '<input type="color" id="ntColor" title="字体颜色" value="#d9435c">' +
        '<select id="ntSize" title="字号">' +
          ["14", "16", "18", "22", "28", "36"].map((s) => '<option value="' + s + '">' + s + 'px</option>').join("") +
        '</select>' +
        '<span class="nt-sep"></span>' +
        '<button class="nt-btn" id="ntImg" title="插入图片">🖼</button>' +
        '<button class="nt-btn' + (NOTE.pen.on ? " on" : "") + '" id="ntPen" title="画笔">✏</button>' +
        '<input type="color" id="ntPenColor" title="画笔颜色" value="' + NOTE.pen.color + '">' +
        '<input type="range" id="ntPenW" min="1" max="16" value="' + NOTE.pen.width + '" title="画笔粗细" style="width:70px">' +
        '<button class="nt-btn" id="ntClear" title="清除笔迹">🧽</button>' +
        '<span class="nt-sep"></span>' +
        '<button class="nt-btn" id="ntUndo" title="撤销文字编辑">↶</button>' +
        '<span class="spacer"></span>' +
        '<button class="btn sm" id="ntExport">导出 PNG</button>' +
      '</div>' +
      '<div class="note-stage" id="noteStage">' +
        '<div class="note-card" id="noteCard" contenteditable="true" spellcheck="false" ' +
          'style="background:' + n.bg + '"></div>' +
        '<canvas id="notePen"></canvas>' +
      '</div>' +
      '<div class="note-foot">' +
        '<input type="text" id="ntName" class="nt-name" value="' + esc(n.name || "") + '" placeholder="便签名字">' +
        '<span class="hint" id="ntState">已保存</span>' +
        '<div class="spacer"></div>' +
        '<span class="hint" id="ntCount"></span>' +
        '<button class="btn sm danger" id="ntDel">删除</button>' +
      '</div>' +
    '</div>';

  const card = $("#noteCard");
  card.innerHTML = n.html || "";
  noteBindEditor();
  noteSyncCardSize();
  noteRedrawPen();
  noteUpdateCount();

  $("#ntExport").onclick = noteExportPNG;
  $("#ntDel").onclick = async () => {
    if (!NOTE.curId) { noteBlank(); return; }
    if (!confirm("删除这张便签？")) return;
    await api("/api/projects/delete", { method: "POST", body: { id: NOTE.curId } });
    NOTE.curId = null; NOTE.cur = null;
    await noteLoadList();
    notePaintList();
    noteOpenOrBlank();
    toast("已删除", "ok");
  };
}

function noteBindEditor() {
  const card = $("#noteCard");
  const stage = $("#noteStage");
  const pen = $("#notePen");
  if (!card || !pen) return;

  $$("[data-cmd]").forEach((b) => b.onmousedown = (e) => e.preventDefault());
  $$("[data-cmd]").forEach((b) => b.onclick = () => {
    document.execCommand(b.dataset.cmd, false, null);
    card.focus();
    noteScheduleSave();
  });

  $("#ntColor").oninput = (e) => {
    card.focus();
    document.execCommand("foreColor", false, e.target.value);
    noteScheduleSave();
  };
  $("#ntSize").onchange = (e) => {
    card.focus();
    noteApplyStyle({ fontSize: e.target.value + "px" });
    noteScheduleSave();
  };
  $("#ntImg").onclick = async () => {
    const path = await picker({ mode: "file", filter: "image", title: "选一张图片插进便签" });
    if (!path) return;
    card.focus();
    document.execCommand("insertHTML", false,
      '<img src="/api/media?path=' + enc(path) + '" style="max-width:100%;border-radius:8px;display:block;margin:8px 0">');
    noteScheduleSave();
    setTimeout(noteSyncCardSize, 300);
  };

  const setPen = (on) => {
    NOTE.pen.on = on;
    pen.style.pointerEvents = on ? "auto" : "none";
    pen.classList.toggle("drawing", on);
    card.contentEditable = on ? "false" : "true";
    const b = $("#ntPen");
    if (b) b.classList.toggle("on", on);
  };
  $("#ntPen").onclick = () => setPen(!NOTE.pen.on);
  setPen(NOTE.pen.on);

  $("#ntPenColor").oninput = (e) => { NOTE.pen.color = e.target.value; };
  $("#ntPenW").oninput = (e) => { NOTE.pen.width = parseInt(e.target.value, 10); };
  $("#ntClear").onclick = () => {
    if (!NOTE.strokes.length) return;
    NOTE.strokes = [];
    noteRedrawPen();
    noteScheduleSave();
  };
  $("#ntUndo").onclick = () => { document.execCommand("undo"); noteScheduleSave(); };

  card.oninput = () => { noteScheduleSave(); noteUpdateCount(); noteSyncCardSize(); };
  $("#ntName").oninput = (e) => { NOTE.cur.name = e.target.value; noteScheduleSave(); };

  let dn = false;
  pen.onpointerdown = (e) => {
    if (!NOTE.pen.on) return;
    dn = true;
    pen.setPointerCapture(e.pointerId);
    const p = notePenPoint(e);
    NOTE.pen.last = { color: NOTE.pen.color, width: NOTE.pen.width, pts: [p] };
    NOTE.strokes.push(NOTE.pen.last);
    noteRedrawPen();
  };
  pen.onpointermove = (e) => {
    if (!dn || !NOTE.pen.last) return;
    NOTE.pen.last.pts.push(notePenPoint(e));
    noteRedrawPen();
  };
  pen.onpointerup = () => {
    if (!dn) return;
    dn = false;
    NOTE.pen.last = null;
    noteScheduleSave();
  };

  if (window.ResizeObserver) {
    if (NOTE._ro) NOTE._ro.disconnect();
    NOTE._ro = new ResizeObserver(() => { noteSyncCardSize(); });
    NOTE._ro.observe(card);
  }
}

function noteSyncCardSize() {
  const card = $("#noteCard");
  const pen = $("#notePen");
  if (!card || !pen) return;
  const w = card.clientWidth, h = card.clientHeight;
  if (pen.width !== w * 2 || pen.height !== h * 2) noteRedrawPen();
  pen.style.width = w + "px";
  pen.style.height = h + "px";
  pen.style.left = card.offsetLeft + "px";
  pen.style.top = card.offsetTop + "px";
}

function notePenPoint(e) {
  const card = $("#noteCard");
  const r = card.getBoundingClientRect();
  return [
    Math.round((e.clientX - r.left) * 10) / 10,
    Math.round((e.clientY - r.top) * 10) / 10,
  ];
}

function noteRedrawPen() {
  const cv = $("#notePen");
  const card = $("#noteCard");
  if (!cv || !card) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(10, card.clientWidth), h = Math.max(10, card.clientHeight);
  cv.width = w * dpr; cv.height = h * dpr;
  cv.style.width = w + "px"; cv.style.height = h + "px";
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  c.lineCap = "round"; c.lineJoin = "round";
  NOTE.strokes.forEach((s) => {
    if (!s.pts || !s.pts.length) return;
    c.strokeStyle = s.color;
    c.fillStyle = s.color;
    c.lineWidth = s.width;
    if (s.pts.length === 1) {
      c.beginPath(); c.arc(s.pts[0][0], s.pts[0][1], Math.max(1, s.width / 2), 0, Math.PI * 2); c.fill();
      return;
    }
    c.beginPath();
    s.pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.stroke();
  });
}

function noteApplyStyle(style) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  if (range.collapsed) return;
  const span = document.createElement("span");
  Object.keys(style).forEach((k) => { span.style[k] = style[k]; });
  try {
    range.surroundContents(span);
  } catch (e) {
    const frag = range.extractContents();
    span.appendChild(frag);
    range.insertNode(span);
  }
  sel.removeAllRanges();
  const r2 = document.createRange();
  r2.selectNodeContents(span);
  sel.addRange(r2);
}

function noteUpdateCount() {
  const card = $("#noteCard");
  const c = $("#ntCount");
  if (card && c) c.textContent = (card.innerText || "").replace(/\s/g, "").length + " 字";
}

function noteScheduleSave() {
  const state = $("#ntState");
  if (state) state.textContent = "输入中…";
  clearTimeout(NOTE.timer);
  NOTE.timer = setTimeout(noteSave, 800);
}

async function noteSave() {
  if (!NOTE.cur) return;
  const card = $("#noteCard");
  const nameEl = $("#ntName");
  NOTE.cur.html = card ? card.innerHTML : NOTE.cur.html;
  NOTE.cur.strokes = NOTE.strokes;
  if (nameEl) NOTE.cur.name = nameEl.value;
  try {
    const r = await api("/api/projects", { method: "POST", body: {
      id: NOTE.curId || undefined,
      name: NOTE.cur.name || "未命名便签",
      kind: "note",
      data: { name: NOTE.cur.name, html: NOTE.cur.html, strokes: NOTE.strokes, bg: NOTE.cur.bg },
      summary: ((card ? card.innerText : "") || "").replace(/\s+/g, " ").slice(0, 40),
      group: NOTE.cur.group || "",
    } });
    NOTE.curId = r.id;
    const st = $("#ntState");
    if (st) st.textContent = "已保存";
    await noteLoadList();
    notePaintList();
  } catch (e) {
    const st = $("#ntState");
    if (st) st.textContent = "保存失败";
  }
}

/* ---------------- 导出 PNG ---------------- */
async function noteExportPNG() {
  const card = $("#noteCard");
  if (!card) return;
  const rect = card.getBoundingClientRect();
  const W = Math.round(rect.width), H = Math.round(rect.height);
  const dpr = 2;
  const cv = document.createElement("canvas");
  cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext("2d");
  c.scale(dpr, dpr);
  c.textBaseline = "alphabetic";

  const cs = getComputedStyle(card);
  c.fillStyle = cs.backgroundColor === "rgba(0, 0, 0, 0)" ? "#fffdf7" : cs.backgroundColor;
  c.fillRect(0, 0, W, H);

  card.querySelectorAll("img").forEach((img) => {
    const r = img.getBoundingClientRect();
    if (!img.complete || !img.naturalWidth) return;
    try {
      const ix = r.left - rect.left, iy = r.top - rect.top;
      const sc = Math.max(r.width / img.naturalWidth, r.height / img.naturalHeight);
      const dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
      c.save();
      const rad = 8;
      c.beginPath();
      c.roundRect ? c.roundRect(ix, iy, r.width, r.height, rad) : c.rect(ix, iy, r.width, r.height);
      c.clip();
      c.drawImage(img, ix + (r.width - dw) / 2, iy + (r.height - dh) / 2, dw, dh);
      c.restore();
    } catch (e) {}
  });

  const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT, null);
  let node;
  while ((node = walker.nextNode())) {
    const raw = node.nodeValue;
    if (!raw || !raw.trim()) continue;
    const el = node.parentElement;
    if (!el) continue;
    const st = getComputedStyle(el);
    c.font = st.fontStyle + " " + st.fontWeight + " " + st.fontSize + "/" + st.lineHeight + " " + st.fontFamily;
    c.fillStyle = st.color;
    c.textDecoration = "none";
    const lines = noteSplitLines(node);
    lines.forEach((ln) => {
      const x = ln.x - rect.left;
      const y = ln.y - rect.top;
      c.fillText(ln.text, x, y);
      if ((st.textDecorationLine || "").indexOf("underline") >= 0) {
        const w = c.measureText(ln.text).width;
        const fs = parseFloat(st.fontSize) || 16;
        c.strokeStyle = st.color;
        c.lineWidth = Math.max(1, fs / 16);
        c.beginPath();
        c.moveTo(x, y + Math.max(1.5, fs * 0.12));
        c.lineTo(x + w, y + Math.max(1.5, fs * 0.12));
        c.stroke();
      }
    });
  }

  const pen = $("#notePen");
  if (pen && NOTE.strokes.length) {
    c.lineCap = "round"; c.lineJoin = "round";
    NOTE.strokes.forEach((s) => {
      if (!s.pts || !s.pts.length) return;
      c.strokeStyle = s.color; c.fillStyle = s.color; c.lineWidth = s.width;
      if (s.pts.length === 1) {
        c.beginPath(); c.arc(s.pts[0][0], s.pts[0][1], Math.max(1, s.width / 2), 0, Math.PI * 2); c.fill();
        return;
      }
      c.beginPath();
      s.pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.stroke();
    });
  }

  const a = document.createElement("a");
  a.href = cv.toDataURL("image/png");
  a.download = (NOTE.cur.name || "便签").replace(/[\\/:*?"<>|]/g, "_") + ".png";
  a.click();
  toast("已导出 PNG", "ok");
}

function noteSplitLines(node) {
  const text = node.nodeValue;
  const out = [];
  const probe = document.createRange();
  let cur = null;
  for (let i = 0; i < text.length; i++) {
    probe.setStart(node, i);
    probe.setEnd(node, i + 1);
    const r = probe.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) {
      if (cur) cur.text += text[i];
      continue;
    }
    const top = Math.round(r.top);
    if (!cur) {
      cur = { text: text[i], x: r.left, y: r.bottom - 1, top: top };
    } else if (Math.abs(top - cur.top) > 2) {
      out.push(cur);
      cur = { text: text[i], x: r.left, y: r.bottom - 1, top: top };
    } else {
      cur.text += text[i];
    }
  }
  if (cur) out.push(cur);
  return out;
}

/* ================== 通用「保存库」：多选 / 删除 / 分组 ================== */
async function libPick(opts) {
  const kind = opts.kind || null;
  const title = opts.title || "打开";
  let group = "";
  let sel = [];
  let items = [];

  const m = modal('<div id="libBox"></div>', {
    title: title,
    wide: true,
    footer: '<div class="spacer"></div><button class="btn" id="libClose">关闭</button>',
  });
  const root = m.root;
  const box = root.querySelector("#libBox");
  root.querySelector("#libClose").onclick = m.close;

  async function load() {
    try {
      const r = await api("/api/projects" + (kind ? "?kind=" + kind : ""));
      items = r.projects || [];
    } catch (e) { items = []; }
  }

  function paint() {
    const groups = Array.from(new Set(items.map((p) => p.group).filter(Boolean)));
    const shown = items.filter((p) => !group || p.group === group);
    box.innerHTML =
      '<div class="lib-bar">' +
        '<div class="note-groups">' +
          '<button class="ng' + (!group ? " on" : "") + '" data-g="">全部 ' + items.length + '</button>' +
          groups.map((g) => '<button class="ng' + (group === g ? " on" : "") + '" data-g="' + esc(g) + '">' + esc(g) + '</button>').join("") +
        '</div>' +
        '<div class="spacer"></div>' +
        '<button class="btn sm" id="libAll">全选</button>' +
        '<button class="btn sm" id="libGroup">归到组…</button>' +
        '<button class="btn sm danger" id="libDel">删除选中</button>' +
      '</div>' +
      '<div class="lib-count hint">' + (sel.length ? "已选 " + sel.length + " 个" : "勾选后可以批量删除或分组") + '</div>' +
      '<div class="lib-list">' +
        (shown.length ? shown.map((p) =>
          '<div class="lib-item' + (sel.indexOf(p.id) >= 0 ? " on" : "") + '" data-id="' + p.id + '">' +
            '<input type="checkbox" class="lib-ck"' + (sel.indexOf(p.id) >= 0 ? " checked" : "") + ' data-cid="' + p.id + '">' +
            '<div class="lib-body"><div class="lib-name">' + esc(p.name || "未命名") +
              (p.group ? ' <span class="ni-g">' + esc(p.group) + "</span>" : "") + '</div>' +
              '<div class="lib-sub">' + esc(p.summary || "") + " · " +
              new Date((p.updatedAt || 0) * 1000).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) +
            '</div></div></div>').join("")
          : '<div class="hint" style="padding:16px">' + (opts.emptyHint || "还没有保存过") + "</div>") +
      '</div>';

    box.querySelectorAll(".ng").forEach((b) => b.onclick = () => { group = b.dataset.g; paint(); });
    box.querySelectorAll(".lib-item").forEach((el) => el.onclick = async (e) => {
      if (e.target.classList.contains("lib-ck")) return;
      const doc = await api("/api/project?id=" + el.dataset.id);
      m.close();
      opts.onPick(doc, el.dataset.id);
    });
    box.querySelectorAll(".lib-ck").forEach((ck) => ck.onchange = () => {
      const id = ck.dataset.cid;
      const i = sel.indexOf(id);
      if (ck.checked && i < 0) sel.push(id);
      if (!ck.checked && i >= 0) sel.splice(i, 1);
      paint();
    });
    const all = box.querySelector("#libAll");
    if (all) all.onclick = () => {
      sel = sel.length === shown.length ? [] : shown.map((p) => p.id);
      paint();
    };
    const del = box.querySelector("#libDel");
    if (del) del.onclick = async () => {
      if (!sel.length) return toast("先勾选要删的", "err");
      if (!confirm("删除选中的 " + sel.length + " 个？删了找不回来")) return;
      await api("/api/projects/delete", { method: "POST", body: { ids: sel } });
      sel = [];
      await load();
      paint();
      toast("已删除", "ok");
      if (opts.onChange) opts.onChange();
    };
    const grp = box.querySelector("#libGroup");
    if (grp) grp.onclick = async () => {
      if (!sel.length) return toast("先勾选要归组的", "err");
      const name = prompt("组名（留空 = 取消分组）", "");
      if (name === null) return;
      await api("/api/projects/group", { method: "POST", body: { ids: sel, group: name.trim() } });
      sel = [];
      await load();
      paint();
      toast(name.trim() ? "已归到「" + name.trim() + "」" : "已取消分组", "ok");
      if (opts.onChange) opts.onChange();
    };
  }

  await load();
  paint();
}
