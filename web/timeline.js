/* ================== 视频时间轴（多段拼接 + 字幕 + 配乐 + 工程） ================== */
const TL = {
  clips: [], audios: [], videos: [], style: { fontSize: 52, color: "#FFFFFF", pos: "bottom" },
  projectId: null, projectName: "", timer: null, offset: 0, sel: -1,
};

function tlTime(t) {
  t = Math.max(0, t || 0);
  const m = Math.floor(t / 60), s = t % 60;
  return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1);
}

function tlSegs() {
  if (!App.video) return [];
  const out = [{ path: App.video.path, name: App.video.name, dur: App.video.duration || 0, main: true }];
  (TL.videos || []).forEach((v) => out.push({ path: v.path, name: v.name, dur: v.dur || 0, main: false, id: v.id }));
  return out;
}

function tlTotal() {
  return tlSegs().reduce((a, s) => a + (s.dur || 0), 0) || 0.1;
}

function tlCurrent() {
  return Math.max(0, TL.offset + currentTime());
}

function tlRender(box) {
  if (VID && VID.el && !VID.el.dataset.path) TL.offset = 0;
  box.innerHTML =
    '<div class="card flat">' +
      '<div class="tl-bar">' +
        '<button class="btn sm primary" id="tlAddText">＋ 加字幕</button>' +
        '<button class="btn sm" id="tlAddVideo">＋ 拼接视频</button>' +
        '<button class="btn sm" id="tlAddAudio">＋ 加配乐</button>' +
        '<span class="chip">播放头 <b class="tl-time" id="tlNow">0:00.0</b></span>' +
        '<span class="chip">总时长 <b id="tlDur">' + tlTime(tlTotal()) + '</b></span>' +
        '<div class="spacer"></div>' +
        '<button class="btn sm" id="tlSave">保存工程</button>' +
        '<button class="btn sm" id="tlOpen">打开工程</button>' +
        '<button class="btn sm primary" id="tlExport">导出成片</button>' +
      '</div>' +
      '<canvas class="tl-canvas" id="tlCanvas"></canvas>' +
      '<div class="row" style="margin-top:10px;gap:10px;flex-wrap:wrap">' +
        '<span class="hint">点轨道定位 · 字幕实时预览 · 拼接片段按顺序导出</span>' +
        '<div class="spacer"></div>' +
        '<span class="hint">字号</span><input type="number" id="tlFont" value="' + TL.style.fontSize + '" style="width:64px;padding:5px 6px">' +
        '<input type="color" id="tlColor" value="' + TL.style.color + '" title="字幕颜色">' +
        '<select id="tlPos" style="width:96px;padding:5px 8px">' +
          '<option value="bottom"' + (TL.style.pos === "bottom" ? " selected" : "") + '>底部</option>' +
          '<option value="middle"' + (TL.style.pos === "middle" ? " selected" : "") + '>居中</option>' +
          '<option value="top"' + (TL.style.pos === "top" ? " selected" : "") + '>顶部</option>' +
        '</select>' +
      '</div>' +
      '<div class="tl-list" id="tlList"></div>' +
    '</div>';

  $("#tlAddText").onclick = () => {
    const t = tlCurrent();
    TL.clips.push({ start: +t.toFixed(1), end: +(t + 3).toFixed(1), text: "新字幕" });
    tlDraw(); tlPaintList();
  };
  $("#tlAddVideo").onclick = tlAddVideo;
  $("#tlAddAudio").onclick = async () => {
    const p = await picker({ mode: "file", filter: "audio", start: App.paths.lastAudioDir || App.env.home, title: "选择音频文件" });
    if (!p) return;
    App.paths.lastAudioDir = p.replace(/[\\/][^\\/]*$/, "");
    api("/api/paths", { method: "POST", body: { lastAudioDir: App.paths.lastAudioDir } }).catch(() => {});
    TL.audios.push({ path: p, name: baseName(p), at: +tlCurrent().toFixed(1), volume: 1 });
    tlDraw(); tlPaintList();
  };
  $("#tlSave").onclick = tlSaveProject;
  $("#tlOpen").onclick = tlOpenProject;
  $("#tlExport").onclick = tlExport;
  $("#tlFont").oninput = (e) => { TL.style.fontSize = parseInt(e.target.value, 10) || 52; };
  $("#tlColor").oninput = (e) => { TL.style.color = e.target.value; tlAttachOverlay(); };
  $("#tlPos").onchange = (e) => { TL.style.pos = e.target.value; tlAttachOverlay(); };

  tlAttachOverlay();
  tlPaintList();
  tlDraw();
  if (TL.timer) clearInterval(TL.timer);
  TL.timer = setInterval(() => {
    const el = $("#tlNow");
    if (!el) { clearInterval(TL.timer); TL.timer = null; return; }
    el.textContent = tlTime(tlCurrent());
    tlDraw();
    tlSyncOverlay();
  }, 200);
}

async function tlAddVideo() {
  const p = await picker({ mode: "file", filter: "video", start: App.paths.lastVideoDir || App.env.home, title: "选择要拼接的视频" });
  if (!p) return;
  try {
    const info = await api("/api/probe?path=" + enc(p));
    TL.videos.push({ id: "v" + Date.now().toString(36), path: info.path, name: info.name, dur: info.duration });
    tlDraw(); tlPaintList();
    const d = $("#tlDur");
    if (d) d.textContent = tlTime(tlTotal());
    toast("已拼接：" + info.name + "（" + tlTime(info.duration) + "）", "ok");
  } catch (e) { toast("读取失败: " + e.message, "err"); }
}

function tlAttachOverlay() {
  const shell = document.querySelector(".player-shell");
  if (!shell) return;
  let ov = $("#subOverlay");
  if (!ov) {
    ov = document.createElement("div");
    ov.className = "sub-overlay";
    ov.id = "subOverlay";
    shell.appendChild(ov);
  }
  if (TL.style.pos === "top") { ov.style.bottom = "auto"; ov.style.top = "7%"; }
  else if (TL.style.pos === "middle") { ov.style.bottom = "auto"; ov.style.top = "46%"; }
  else { ov.style.top = "auto"; ov.style.bottom = "7%"; }
  ov.style.color = TL.style.color;
  ov.style.fontSize = Math.max(12, TL.style.fontSize * 0.42) + "px";
}

function tlSyncOverlay() {
  const ov = $("#subOverlay");
  if (!ov) return;
  const t = tlCurrent();
  const cur = TL.clips.filter((c) => t >= c.start && t <= c.end && (c.text || "").trim());
  ov.textContent = cur.map((c) => c.text).join("\n");
}

function tlSeek(t) {
  const segs = tlSegs();
  if (!segs.length) return;
  let acc = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (t < acc + s.dur || i === segs.length - 1) {
      const off = Math.max(0, Math.min(Math.max(0.01, s.dur - 0.05), t - acc));
      const samePath = VID && VID.el && VID.el.dataset.path === s.path;
      TL.offset = acc;
      if (!samePath) {
        if (!VID || !VID.el) return;
        VID.el.dataset.path = s.path;
        VID.el.src = "/api/media?path=" + enc(s.path);
        VID.el.onloadedmetadata = () => {
          VID.el.onloadedmetadata = null;
          try { VID.el.currentTime = off; } catch (e) {}
        };
      } else {
        seekTo(off);
      }
      return;
    }
    acc += s.dur;
  }
}

function tlDraw() {
  const cv = $("#tlCanvas");
  if (!cv) return;
  const W = cv.clientWidth || 900, H = 190;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.height = H + "px";
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);

  const dur = tlTotal();
  const L = 54, R = W - 16;
  const X = (t) => L + (Math.min(Math.max(0, t), dur) / dur) * (R - L);
  const text = cssVar("--text", "#e9edf7");
  const dim = cssVar("--dim", "#98a3ba");
  const faint = cssVar("--faint", "#5f6b84");
  const accent = cssVar("--accent", "#7c8cff");

  c.strokeStyle = "rgba(128,140,160,.2)";
  c.fillStyle = faint;
  c.font = "10px 'Segoe UI', sans-serif";
  c.textAlign = "center";
  let step = 1;
  while ((R - L) / (dur / step) < 46) step *= 2;
  for (let t = 0; t <= dur; t += step) {
    const x = X(t);
    c.beginPath(); c.moveTo(x, 8); c.lineTo(x, 18); c.stroke();
    c.fillText(tlTime(t), x, 30);
  }

  const tracks = [
    { y: 42, h: 26, label: "视频" },
    { y: 76, h: 46, label: "字幕" },
    { y: 130, h: 40, label: "配乐" },
  ];
  tracks.forEach((tr) => {
    c.fillStyle = "rgba(128,140,160,.08)";
    c.fillRect(L, tr.y, R - L, tr.h);
    c.fillStyle = faint;
    c.font = "11px 'Microsoft YaHei UI', sans-serif";
    c.textAlign = "right";
    c.fillText(tr.label, L - 8, tr.y + tr.h / 2 + 4);
  });

  // 视频分段
  let acc = 0;
  tlSegs().forEach((s, i) => {
    const x1 = X(acc), x2 = X(acc + s.dur);
    c.fillStyle = i % 2 ? hexA(accent, 0.22) : hexA(accent, 0.36);
    c.fillRect(x1, 42, Math.max(1, x2 - x1), 26);
    if (i > 0) {
      c.strokeStyle = "rgba(255,255,255,.55)";
      c.beginPath(); c.moveTo(x1, 42); c.lineTo(x1, 68); c.stroke();
    }
    c.save();
    c.beginPath(); c.rect(x1, 42, Math.max(1, x2 - x1), 26); c.clip();
    c.fillStyle = "#0b0e14";
    c.font = "11px 'Microsoft YaHei UI', sans-serif";
    c.textAlign = "left";
    c.fillText((i + 1) + ". " + (s.name || ""), x1 + 6, 59);
    c.restore();
    acc += s.dur;
  });

  // 字幕
  TL.clips.forEach((cl, i) => {
    const x1 = X(cl.start), x2 = Math.max(x1 + 6, X(cl.end));
    c.fillStyle = i === TL.sel ? hexA("#5ee08a", 0.85) : hexA("#5ee08a", 0.45);
    c.fillRect(x1, 80, x2 - x1, 38);
    c.strokeStyle = i === TL.sel ? "#fff" : "rgba(255,255,255,.3)";
    c.lineWidth = i === TL.sel ? 2 : 1;
    c.strokeRect(x1 + 0.5, 80.5, x2 - x1 - 1, 37);
    c.save();
    c.beginPath(); c.rect(x1, 80, x2 - x1, 38); c.clip();
    c.fillStyle = "#0b0e14";
    c.font = "11px 'Microsoft YaHei UI', sans-serif";
    c.textAlign = "left";
    c.fillText(cl.text || "", x1 + 5, 102);
    c.restore();
  });

  // 配乐
  TL.audios.forEach((a) => {
    const x1 = X(a.at), x2 = Math.max(x1 + 10, X(a.at + Math.min(8, dur - a.at)));
    c.fillStyle = hexA("#a06bff", 0.45);
    c.fillRect(x1, 134, x2 - x1, 32);
    c.save(); c.beginPath(); c.rect(x1, 134, x2 - x1, 32); c.clip();
    c.fillStyle = "#0b0e14";
    c.font = "11px 'Microsoft YaHei UI', sans-serif";
    c.textAlign = "left";
    c.fillText("♪ " + (a.name || ""), x1 + 5, 154);
    c.restore();
  });

  const px = X(tlCurrent());
  c.strokeStyle = "#ff6b81";
  c.lineWidth = 2;
  c.beginPath(); c.moveTo(px, 8); c.lineTo(px, H - 10); c.stroke();
  c.fillStyle = "#ff6b81";
  c.beginPath(); c.moveTo(px - 5, 8); c.lineTo(px + 5, 8); c.lineTo(px, 16); c.closePath(); c.fill();

  cv.onclick = (e) => {
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    if (x < L) return;
    const t = ((x - L) / (R - L)) * dur;
    tlSeek(t);
    TL.sel = -1;
    TL.clips.forEach((cl, i) => { if (t >= cl.start && t <= cl.end) TL.sel = i; });
    tlDraw(); tlPaintList();
  };
}

function tlPaintList() {
  const box = $("#tlList");
  if (!box) return;
  const rows = [];
  if (TL.videos.length) {
    rows.push('<div class="hint" style="margin:4px 0 2px">拼接片段（按顺序接在主视频后面）</div>');
    TL.videos.forEach((v, i) => {
      rows.push('<div class="tl-item" data-kind="video" data-i="' + i + '">' +
        '<span class="hint">#' + (i + 2) + " · " + tlTime(v.dur) + '</span>' +
        '<span class="tt" title="' + esc(v.path) + '">' + esc(v.name) + '</span>' +
        '<button class="btn sm ghost" data-vup="' + i + '">↑</button>' +
        '<button class="del" data-rmvideo="' + i + '">×</button></div>');
    });
  }
  if (TL.clips.length) {
    rows.push('<div class="hint" style="margin:8px 0 2px">字幕</div>');
    TL.clips.forEach((cl, i) => {
      rows.push('<div class="tl-item" data-kind="text" data-i="' + i + '">' +
        '<span><input type="number" step="0.1" value="' + cl.start + '" data-f="start" style="width:52px;padding:3px 4px"> ~ ' +
        '<input type="number" step="0.1" value="' + cl.end + '" data-f="end" style="width:52px;padding:3px 4px"></span>' +
        '<input type="text" data-f="text" value="' + esc(cl.text) + '" style="padding:4px 8px">' +
        '<button class="btn sm ghost" data-goto="' + i + '">定位</button>' +
        '<button class="del" data-rm="' + i + '">×</button></div>');
    });
  }
  if (TL.audios.length) {
    rows.push('<div class="hint" style="margin:8px 0 2px">配乐</div>');
    TL.audios.forEach((a, i) => {
      rows.push('<div class="tl-item" data-kind="audio" data-i="' + i + '">' +
        '<span><input type="number" step="0.1" value="' + a.at + '" data-f="at" style="width:54px;padding:3px 4px"> s</span>' +
        '<span class="tt" title="' + esc(a.path) + '">♪ ' + esc(a.name) + '</span>' +
        '<input type="number" step="0.1" max="4" min="0" value="' + a.volume + '" data-f="volume" style="width:54px;padding:3px 4px">' +
        '<button class="del" data-rmaudio="' + i + '">×</button></div>');
    });
  }
  if (!rows.length) {
    box.innerHTML = '<div class="hint" style="padding:10px 4px">时间轴还是空的。可以先「＋ 拼接视频」把几段素材接起来，再「＋ 加字幕」和「＋ 加配乐」。</div>';
    return;
  }
  box.innerHTML = rows.join("");
  $$("[data-f]", box).forEach((inp) => inp.onchange = () => {
    const row = inp.closest(".tl-item");
    const i = parseInt(row.dataset.i, 10);
    const f = inp.dataset.f;
    const v = parseFloat(inp.value);
    if (row.dataset.kind === "text") {
      TL.clips[i][f] = f === "text" ? inp.value : (isNaN(v) ? 0 : v);
      if (TL.clips[i].end <= TL.clips[i].start) TL.clips[i].end = TL.clips[i].start + 1;
    } else {
      TL.audios[i][f] = isNaN(v) ? 0 : v;
    }
    tlDraw();
  });
  $$("[data-rm]", box).forEach((b) => b.onclick = () => { TL.clips.splice(parseInt(b.dataset.rm, 10), 1); tlPaintList(); tlDraw(); });
  $$("[data-rmaudio]", box).forEach((b) => b.onclick = () => { TL.audios.splice(parseInt(b.dataset.rmaudio, 10), 1); tlPaintList(); tlDraw(); });
  $$("[data-rmvideo]", box).forEach((b) => b.onclick = () => {
    TL.videos.splice(parseInt(b.dataset.rmvideo, 10), 1);
    const d = $("#tlDur");
    if (d) d.textContent = tlTime(tlTotal());
    tlPaintList(); tlDraw();
  });
  $$("[data-vup]", box).forEach((b) => b.onclick = () => {
    const i = parseInt(b.dataset.vup, 10);
    if (i > 0) { const t = TL.videos[i]; TL.videos[i] = TL.videos[i - 1]; TL.videos[i - 1] = t; }
    tlPaintList(); tlDraw();
  });
  $$("[data-goto]", box).forEach((b) => b.onclick = () => {
    const i = parseInt(b.dataset.goto, 10);
    tlSeek(TL.clips[i].start + 0.05);
  });
}

async function tlSaveProject() {
  if (!App.video) return;
  const name = prompt("工程名称", TL.projectName || (App.video.name + " 的工程"));
  if (name === null) return;
  try {
    const r = await api("/api/projects", { method: "POST", body: {
      id: TL.projectId, name: name || "视频工程", kind: "video",
      data: { video: App.video.path, name: App.video.name, clips: TL.clips, audios: TL.audios,
              videos: TL.videos, style: TL.style },
      summary: TL.clips.length + " 条字幕 · " + TL.audios.length + " 段配乐 · " + TL.videos.length + " 段拼接",
    } });
    TL.projectId = r.id; TL.projectName = r.name;
    toast("工程已保存：" + r.name, "ok");
  } catch (e) { toast("保存失败: " + e.message, "err"); }
}

async function tlOpenProject() {
  if (typeof libPick === "function") {
    libPick({ kind: "video", title: "打开工程", emptyHint: "还没有保存过工程", onPick: async (doc) => {
      const d = doc.data || {};
      if (d.video && (!App.video || d.video !== App.video.path)) {
        await loadVideo(d.video);
        App.tool = "timeline";
        renderVideo($("#view"));
      }
      TL.clips = d.clips || [];
      TL.audios = d.audios || [];
      TL.videos = d.videos || [];
      TL.style = d.style || TL.style;
      TL.projectId = doc.id;
      TL.projectName = doc.name;
      TL.offset = 0;
      if (typeof tlDraw === "function") tlDraw();
      toast("已打开工程：" + doc.name, "ok");
    } });
    return;
  }
  try {
    const list = (await api("/api/projects?kind=video")).projects;
    if (!list.length) return toast("还没有保存过工程", "err");
    const m = modal('<div class="data-rows" id="projPick2"></div>', { title: "打开工程" });
    const box = $("#projPick2", m.root);
    box.innerHTML = list.map((p) =>
      '<div class="note-item" data-id="' + p.id + '"><span class="dd">🎬</span><span class="tt">' + esc(p.name) +
      "<br><span class='hint'>" + esc(p.summary || "") + " · " + new Date((p.updatedAt || 0) * 1000).toLocaleString("zh-CN") +
      '</span></span><button class="del" data-del="' + p.id + '">×</button></div>').join("");
    $$(".note-item", box).forEach((it) => it.onclick = async (e) => {
      if (e.target.dataset.del) return;
      const doc = await api("/api/project?id=" + it.dataset.id);
      const d = doc.data || {};
      if (d.video && (!App.video || d.video !== App.video.path)) {
        await loadVideo(d.video);
        App.tool = "timeline";
        renderVideo($("#view"));
      }
      TL.clips = d.clips || [];
      TL.audios = d.audios || [];
      TL.videos = d.videos || [];
      TL.style = d.style || TL.style;
      TL.projectId = doc.id;
      TL.projectName = doc.name;
      TL.offset = 0;
      m.close();
      renderTool();
      toast("已打开：" + doc.name, "ok");
    });
    $$("[data-del]", box).forEach((b) => b.onclick = async (e) => {
      e.stopPropagation();
      if (!confirm("删除这个工程？")) return;
      await api("/api/projects/delete", { method: "POST", body: { id: b.dataset.del } });
      b.closest(".note-item").remove();
    });
  } catch (e) { toast("读取失败: " + e.message, "err"); }
}

function tlExport() {
  if (!App.video) return;
  if (!TL.clips.length && !TL.videos.length && !TL.audios.length) return toast("时间轴还是空的", "err");
  const outDir = App.forms.volume.outDir || App.env.outDir;
  startJob("timeline", {
    input: App.video.path,
    videos: TL.videos.map((v) => ({ path: v.path })),
    clips: TL.clips, audios: TL.audios, outDir: outDir,
    fontSize: TL.style.fontSize, color: TL.style.color, pos: TL.style.pos,
  }, "导出成片");
}

function tlDetach() {
  if (TL.timer) { clearInterval(TL.timer); TL.timer = null; }
  const ov = $("#subOverlay");
  if (ov) ov.remove();
  if (VID && VID.el) {
    delete VID.el.dataset.path;
    if (App.video) VID.el.src = "/api/media?path=" + enc(App.video.path);
  }
  TL.offset = 0;
}
