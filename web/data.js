/* ================== 数据视图：分级表 + 统计图（多系列） ================== */
const DATA_V = { tab: "tiers" };
const PALETTE = ["#ff5d8f", "#ff8a3d", "#ffd166", "#5ee08a", "#4fc3f7", "#a06bff", "#f472b6", "#94a3b8", "#22d3ee", "#f97316"];

const CHART = {
  type: "bar",
  title: "我的评分",
  labels: ["SS", "S", "A", "B", "C"],
  catColors: ["#ff5d8f", "#ff8a3d", "#ffd166", "#5ee08a", "#4fc3f7"],
  series: [
    { name: "本月", kind: "bar", color: "#7c8cff", values: [2, 5, 8, 6, 3] },
    { name: "上月", kind: "bar", color: "#ff8a3d", values: [1, 4, 6, 9, 2] },
  ],
};

function chartMaxSeries() {
  return CHART.series.length ? CHART.series : [{ name: "数值", kind: "bar", color: "#7c8cff", values: [] }];
}

async function renderData(box) {
  box.innerHTML =
    '<div class="data-tabs">' +
      '<button data-tab="tiers" class="' + (DATA_V.tab === "tiers" ? "on" : "") + '">🏷 分级表</button>' +
      '<button data-tab="chart" class="' + (DATA_V.tab === "chart" ? "on" : "") + '">📊 统计图</button>' +
    '</div><div id="dataPanel"></div>';
  $$(".data-tabs button", box).forEach((b) => b.onclick = () => {
    DATA_V.tab = b.dataset.tab;
    $$(".data-tabs button", box).forEach((x) => x.classList.toggle("on", x === b));
    showDataPanel();
  });
  showDataPanel();
}

async function showDataPanel() {
  const panel = $("#dataPanel");
  if (!panel) return;
  if (DATA_V.tab === "tiers") {
    if (!TIERS.data) {
      try { TIERS.data = await api("/api/tiers"); } catch (e) { panel.innerHTML = '<div class="banner">读取失败：' + esc(e.message) + '</div>'; return; }
    }
    paintTiers(panel);
  } else {
    renderChartPanel(panel);
  }
}

/* ---------------------------------------------------------------- 图表面板 */
function renderChartPanel(panel) {
  panel.innerHTML =
    '<div class="chart-layout">' +
      '<div class="card flat">' +
        '<h4 class="card-title">图表<span class="sub">多系列</span></h4>' +
        '<div class="field"><label>标题</label><input type="text" id="chartTitle" value="' + esc(CHART.title) + '"></div>' +
        '<div class="field"><label>图表类型</label>' +
          '<div class="seg block" id="chartType" style="flex-wrap:wrap">' +
            [["bar", "柱状图"], ["line", "折线图"], ["combo", "组合图"], ["pie", "饼图"], ["radar", "雷达图"]]
              .map((t) => '<button data-t="' + t[0] + '" class="' + (CHART.type === t[0] ? "on" : "") + '">' + t[1] + "</button>").join("") +
          '</div>' +
          '<div class="hint" style="margin-top:6px">柱状图多系列＝簇状柱形图；折线图多系列＝多条折线；组合图＝柱+线</div>' +
        '</div>' +
        '<button class="btn primary" id="chartEdit" style="width:100%">✎ 编辑数据</button>' +
        '<div class="chart-opts">' +
          '<button class="btn sm" id="chartSave">保存草稿</button>' +
          '<button class="btn sm" id="chartLoad">读取草稿</button>' +
          '<button class="btn sm ghost" id="chartReset">重置</button>' +
        '</div>' +
      '</div>' +
      '<div class="card flat">' +
        '<div class="row" style="margin-bottom:10px">' +
          '<div class="spacer"></div>' +
          '<button class="btn primary sm" id="chartExport">导出图片</button>' +
        '</div>' +
        '<div class="chart-canvas-box"><canvas id="chartCanvas" class="chart-canvas"></canvas></div>' +
        '<div class="chart-legend" id="chartLegend"></div>' +
      '</div>' +
    '</div>';

  $("#chartTitle").oninput = (e) => { CHART.title = e.target.value; drawChart(); };
  $$("#chartType button").forEach((b) => b.onclick = () => {
    CHART.type = b.dataset.t;
    $$("#chartType button").forEach((x) => x.classList.toggle("on", x === b));
    drawChart();
  });
  $("#chartEdit").onclick = openChartEditor;
  $("#chartSave").onclick = chartSaveDraft;
  $("#chartLoad").onclick = chartLoadDraft;
  $("#chartReset").onclick = () => {
    CHART.labels = ["SS", "S", "A", "B", "C"];
    CHART.catColors = ["#ff5d8f", "#ff8a3d", "#ffd166", "#5ee08a", "#4fc3f7"];
    CHART.series = [
      { name: "本月", kind: "bar", color: "#7c8cff", values: [2, 5, 8, 6, 3] },
      { name: "上月", kind: "bar", color: "#ff8a3d", values: [1, 4, 6, 9, 2] },
    ];
    drawChart();
  };
  $("#chartExport").onclick = () => exportCanvas($("#chartCanvas"), (CHART.title || "统计图") + ".png");
  drawChart();
}

function openChartEditor() {
  const m = modal(
    '<div class="field"><label>类别（用逗号分隔，比如：SS, S, A, B, C）</label>' +
      '<input type="text" id="edLabels" value="' + esc(CHART.labels.join(", ")) + '"></div>' +
    '<div class="field"><label>系列</label><div id="edSeries"></div>' +
      '<button class="btn sm" id="edAdd" style="margin-top:8px">＋ 添加系列</button>' +
      '<button class="btn sm ghost" id="edFromTier" style="margin-top:8px">用分级表数据</button></div>' +
    '<div class="hint">每个系列可以单独选择「柱」还是「线」，柱状 + 折线混在一起就是组合图。</div>',
    { title: "编辑图表数据", wide: true,
      footer: '<button class="btn" data-x3>取消</button><button class="btn primary" id="edOk">完成</button>' });

  const root = m.root;
  const valW = Math.max(46, Math.min(70, Math.floor(560 / Math.max(1, CHART.labels.length))));

  function paint() {
    const box = $("#edSeries", root);
    box.innerHTML = CHART.series.map((s, i) =>
      '<div class="ed-row" data-i="' + i + '">' +
        '<input type="color" class="col" data-f="color" value="' + (s.color || PALETTE[i % PALETTE.length]) + '">' +
        '<input type="text" data-f="name" value="' + esc(s.name) + '" style="width:96px">' +
        '<select data-f="kind" style="width:74px">' +
          '<option value="bar"' + (s.kind === "bar" ? " selected" : "") + '>柱</option>' +
          '<option value="line"' + (s.kind === "line" ? " selected" : "") + '>线</option></select>' +
        CHART.labels.map((L, j) => '<input type="number" data-f="v" data-j="' + j + '" value="' +
          (s.values[j] == null ? "" : s.values[j]) + '" style="width:' + valW + 'px" title="' + esc(L) + '">').join("") +
        '<button class="del" data-rm="' + i + '">×</button>' +
      '</div>').join("");
    $$("[data-f]", box).forEach((inp) => {
      inp.oninput = () => {
        const i = parseInt(inp.closest(".ed-row").dataset.i, 10);
        const s = CHART.series[i];
        if (inp.dataset.f === "v") {
          s.values[parseInt(inp.dataset.j, 10)] = inp.value === "" ? 0 : parseFloat(inp.value);
        } else if (inp.dataset.f === "name") s.name = inp.value;
        else s.color = inp.value;
        drawChart();
      };
      inp.onchange = () => {
        const i = parseInt(inp.closest(".ed-row").dataset.i, 10);
        if (inp.dataset.f === "kind") { CHART.series[i].kind = inp.value; drawChart(); }
      };
    });
    $$("[data-rm]", box).forEach((b) => b.onclick = () => {
      CHART.series.splice(parseInt(b.dataset.rm, 10), 1);
      if (!CHART.series.length) CHART.series.push({ name: "系列1", kind: "bar", color: "#7c8cff", values: CHART.labels.map(() => 0) });
      paint(); drawChart();
    });
  }

  $("#edLabels", root).onchange = (e) => {
    const parts = e.target.value.split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean);
    if (!parts.length) return;
    CHART.labels = parts;
    CHART.series.forEach((s) => {
      const v = s.values.slice(0, parts.length);
      while (v.length < parts.length) v.push(0);
      s.values = v;
    });
    while (CHART.catColors.length < parts.length) CHART.catColors.push(PALETTE[CHART.catColors.length % PALETTE.length]);
    paint(); drawChart();
  };
  $("#edAdd", root).onclick = () => {
    CHART.series.push({ name: "系列" + (CHART.series.length + 1), kind: "bar",
      color: PALETTE[CHART.series.length % PALETTE.length], values: CHART.labels.map(() => 0) });
    paint(); drawChart();
  };
  $("#edFromTier", root).onclick = async () => {
    try {
      const t = await api("/api/tiers");
      CHART.labels = t.tiers.map((x) => x.name);
      CHART.catColors = t.tiers.map((x, i) => x.color || PALETTE[i % PALETTE.length]);
      CHART.series = [{ name: "数量", kind: "bar", color: "#7c8cff", values: t.tiers.map((x) => (x.items || []).length) }];
      $("#edLabels", root).value = CHART.labels.join(", ");
      paint(); drawChart();
      toast("已用分级表数据填充", "ok");
    } catch (e) { toast("读取失败：" + e.message, "err"); }
  };
  $("[data-x3]", root).onclick = m.close;
  $("#edOk", root).onclick = m.close;
  paint();
}

/* ---------------------------------------------------------------- 绘制 */
function cssVar(name, fb) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fb;
}

function hexA(hex, a) {
  const h = (hex || "#7c8cff").replace("#", "");
  const n = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
  const r = parseInt(n.slice(0, 2), 16) || 0, g = parseInt(n.slice(2, 4), 16) || 0, b = parseInt(n.slice(4, 6), 16) || 0;
  return "rgba(" + r + "," + g + "," + b + "," + a + ")";
}

function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function clipText(c, text, maxW) {
  let t = text || "";
  if (c.measureText(t).width <= maxW) return t;
  while (t.length > 1 && c.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

function drawChart() {
  const cv = $("#chartCanvas");
  if (!cv) return;
  const W = 900, H = 560;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = "100%"; cv.style.height = "auto";
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);

  const text = cssVar("--text", "#e9edf7");
  const dim = cssVar("--dim", "#98a3ba");
  const faint = cssVar("--faint", "#5f6b84");

  c.fillStyle = text;
  c.font = "600 26px 'Microsoft YaHei UI','Segoe UI',sans-serif";
  c.textAlign = "center";
  c.fillText(CHART.title || "统计图", W / 2, 44);

  const labels = CHART.labels || [];
  const series = (CHART.series || []).filter((s) => s);
  if (!labels.length || !series.length) {
    c.fillStyle = faint;
    c.font = "16px 'Microsoft YaHei UI',sans-serif";
    c.fillText("还没有数据，点「编辑数据」加几行吧", W / 2, H / 2);
    $("#chartLegend").innerHTML = "";
    return;
  }

  if (CHART.type === "pie") drawPie(c, labels, series[0], W, H, text, dim, faint);
  else if (CHART.type === "radar") drawRadar(c, labels, series, W, H, text, dim, faint);
  else if (CHART.type === "line") drawSeriesChart(c, labels, series.map((s) => Object.assign({}, s, { kind: "line" })), W, H, text, dim, faint);
  else if (CHART.type === "bar") drawSeriesChart(c, labels, series.map((s) => Object.assign({}, s, { kind: "bar" })), W, H, text, dim, faint);
  else drawSeriesChart(c, labels, series, W, H, text, dim, faint);

  // 图例
  if (CHART.type === "pie") {
    $("#chartLegend").innerHTML = labels.map((L, i) =>
      '<span><i style="background:' + (CHART.catColors[i] || PALETTE[i % PALETTE.length]) + '"></i>' + esc(L) +
      " " + (series[0].values[i] == null ? 0 : series[0].values[i]) + "</span>").join("");
  } else {
    $("#chartLegend").innerHTML = series.map((s) =>
      '<span><i style="background:' + s.color + '"></i>' + esc(s.name) +
      (s.kind === "line" ? "（折线）" : "") + "</span>").join("");
  }
}

function drawSeriesChart(c, labels, series, W, H, text, dim, faint) {
  const L = 74, R = W - 46, T = 112, B = H - 84;
  const n = labels.length;
  const bars = series.filter((s) => s.kind !== "line");
  const lines = series.filter((s) => s.kind === "line");
  let max = 0;
  series.forEach((s) => s.values.forEach((v) => { if ((v || 0) > max) max = v || 0; }));
  max = max || 1;
  max = niceMax(max);

  // 网格
  for (let g = 0; g <= 4; g++) {
    const y = T + ((B - T) / 4) * g;
    c.beginPath(); c.moveTo(L, y); c.lineTo(R, y);
    c.strokeStyle = "rgba(128,140,160,.18)"; c.lineWidth = 1; c.stroke();
    c.fillStyle = faint; c.font = "12px 'Segoe UI',sans-serif"; c.textAlign = "right";
    c.fillText(fmtNum(max - (max / 4) * g), L - 12, y + 4);
  }

  const groupW = (R - L) / n;
  const cx = (i) => L + groupW * i + groupW / 2;

  // 簇状柱
  if (bars.length) {
    const m = bars.length;
    const bw = Math.max(8, Math.min(40, (groupW * 0.72) / m));
    labels.forEach((Lb, i) => {
      const start = cx(i) - (bw * m + 6 * (m - 1)) / 2;
      bars.forEach((s, j) => {
        const v = s.values[i] || 0;
        const h = Math.max(1, (v / max) * (B - T));
        const x = start + j * (bw + 6);
        const y = B - h;
        const g2 = c.createLinearGradient(0, y, 0, B);
        g2.addColorStop(0, s.color);
        g2.addColorStop(1, hexA(s.color, 0.5));
        roundRect(c, x, y, bw, h, Math.min(6, bw / 2.4));
        c.fillStyle = g2; c.fill();
        if (m <= 3) {
          c.fillStyle = text; c.font = "600 11px 'Segoe UI',sans-serif"; c.textAlign = "center";
          c.fillText(fmtNum(v), x + bw / 2, y - 7);
        }
      });
      c.fillStyle = dim; c.font = "12px 'Microsoft YaHei UI',sans-serif"; c.textAlign = "center";
      c.fillText(clipText(c, Lb, groupW - 6), cx(i), B + 24);
    });
  } else {
    labels.forEach((Lb, i) => {
      c.fillStyle = dim; c.font = "12px 'Microsoft YaHei UI',sans-serif"; c.textAlign = "center";
      c.fillText(clipText(c, Lb, groupW - 6), cx(i), B + 24);
    });
  }

  // 折线
  lines.forEach((s) => {
    const pts = labels.map((_, i) => [cx(i), B - (Math.max(0, s.values[i] || 0) / max) * (B - T)]);
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.strokeStyle = s.color; c.lineWidth = 3; c.lineJoin = "round";
    c.shadowColor = hexA(s.color, 0.55); c.shadowBlur = 10;
    c.stroke();
    c.shadowBlur = 0;
    pts.forEach((p, i) => {
      c.beginPath(); c.arc(p[0], p[1], 5, 0, Math.PI * 2);
      c.fillStyle = s.color; c.fill();
      c.strokeStyle = "#fff"; c.lineWidth = 2; c.stroke();
      c.fillStyle = s.color; c.font = "600 12px 'Segoe UI',sans-serif"; c.textAlign = "center";
      c.fillText(fmtNum(s.values[i] || 0), p[0], p[1] - 13);
    });
  });

  // 折线且无柱时补一个零线
  if (!bars.length) {
    c.beginPath(); c.moveTo(L, B); c.lineTo(R, B); c.strokeStyle = "rgba(128,140,160,.35)"; c.stroke();
  }
}

function niceMax(v) {
  if (v <= 5) return 5;
  const raw = v / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 3 ? 3 : n <= 5 ? 5 : 10;
  return m * p * 4;
}

function fmtNum(v) {
  if (v == null) return "0";
  return Math.abs(v - Math.round(v)) < 0.01 ? String(Math.round(v)) : v.toFixed(1);
}

function drawPie(c, labels, s, W, H, text, dim, faint) {
  const vals = labels.map((_, i) => Math.max(0, s.values[i] || 0));
  const total = vals.reduce((a, b) => a + b, 0);
  const cx = W / 2, cy = H / 2 + 18, R = Math.min(W, H) * 0.3;
  if (total <= 0) {
    c.fillStyle = faint; c.font = "16px 'Microsoft YaHei UI',sans-serif"; c.textAlign = "center";
    c.fillText("数值都是 0", W / 2, H / 2); return;
  }
  let a0 = -Math.PI / 2;
  vals.forEach((v, i) => {
    const ang = (v / total) * Math.PI * 2;
    c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, a0, a0 + ang); c.closePath();
    c.fillStyle = CHART.catColors[i] || PALETTE[i % PALETTE.length];
    c.fill();
    c.strokeStyle = "rgba(0,0,0,.18)"; c.lineWidth = 2; c.stroke();
    if (ang > 0.24) {
      const mid = a0 + ang / 2;
      c.fillStyle = "#fff"; c.font = "600 15px 'Segoe UI',sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(((v / total) * 100).toFixed(0) + "%", cx + Math.cos(mid) * R * 0.64, cy + Math.sin(mid) * R * 0.64);
      c.textBaseline = "alphabetic";
    }
    a0 += ang;
  });
  c.beginPath(); c.arc(cx, cy, R * 0.42, 0, Math.PI * 2);
  c.fillStyle = cssVar("--panel-solid", "#12161f"); c.fill();
  c.fillStyle = text; c.font = "700 30px 'Segoe UI',sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(String(total), cx, cy - 6);
  c.fillStyle = dim; c.font = "13px 'Microsoft YaHei UI',sans-serif";
  c.fillText(s.name || "合计", cx, cy + 20);
  c.textBaseline = "alphabetic";
}

function drawRadar(c, labels, seriesList, W, H, text, dim, faint) {
  const cx = W / 2, cy = H / 2 + 16, R = Math.min(W, H) * 0.36;
  const n = labels.length;
  let max = 1;
  seriesList.forEach((s) => labels.forEach((_, i) => {
    const v = Math.max(0, s.values[i] || 0);
    if (v > max) max = v;
  }));
  const pt = (i, ratio) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * R * ratio, cy + Math.sin(a) * R * ratio];
  };
  for (let g = 1; g <= 4; g++) {
    c.beginPath();
    for (let i = 0; i < n; i++) { const p = pt(i, g / 4); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }
    c.closePath();
    c.strokeStyle = g === 4 ? faint : "rgba(128,140,160,.2)"; c.lineWidth = 1; c.stroke();
  }
  for (let i = 0; i < n; i++) {
    const p = pt(i, 1);
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(p[0], p[1]);
    c.strokeStyle = "rgba(128,140,160,.2)"; c.stroke();
    const lp = pt(i, 1.17);
    c.fillStyle = dim; c.font = "12px 'Microsoft YaHei UI',sans-serif";
    c.textAlign = lp[0] < cx - 6 ? "right" : (lp[0] > cx + 6 ? "left" : "center");
    c.fillText(labels[i], lp[0], lp[1] + 4);
  }
  seriesList.forEach((s) => {
    const vals = labels.map((_, i) => Math.max(0, s.values[i] || 0));
    c.beginPath();
    vals.forEach((v, i) => {
      const p = pt(i, Math.max(0.02, v / max));
      i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]);
    });
    c.closePath();
    c.fillStyle = hexA(s.color, 0.16);
    c.strokeStyle = s.color; c.lineWidth = 2.5; c.lineJoin = "round";
    c.fill(); c.stroke();
    vals.forEach((v, i) => {
      const p = pt(i, Math.max(0.02, v / max));
      c.beginPath(); c.arc(p[0], p[1], 4, 0, Math.PI * 2);
      c.fillStyle = s.color; c.fill();
      c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.stroke();
    });
  });
  // 数值标签只在系列少时画
  if (seriesList.length <= 3) {
    seriesList.forEach((s, si) => {
      labels.forEach((_, i) => {
        const v = Math.max(0, s.values[i] || 0);
        const p = pt(i, Math.max(0.02, v / max));
        c.fillStyle = s.color;
        c.font = "700 11px 'Segoe UI',sans-serif";
        c.textAlign = "center";
        c.fillText(fmtNum(v), p[0] + (si ? 12 : -12), p[1] - 7 + (si ? 9 : -9));
      });
    });
  }
}

/* ---------------------------------------------------------------- 草稿 */
function chartPayload() {
  return { type: CHART.type, title: CHART.title, labels: CHART.labels, catColors: CHART.catColors, series: CHART.series };
}

function applyChartPayload(d) {
  if (!d) return;
  CHART.type = d.type || "bar";
  CHART.title = d.title || "统计图";
  if (d.series) {
    CHART.labels = d.labels || [];
    CHART.catColors = d.catColors || [];
    CHART.series = d.series;
  } else if (d.rows) {
    CHART.labels = d.rows.map((r) => r.label);
    CHART.catColors = d.rows.map((r, i) => r.color || PALETTE[i % PALETTE.length]);
    CHART.series = [{ name: "数值", kind: "bar", color: "#7c8cff", values: d.rows.map((r) => r.value || 0) }];
  }
}

async function chartSaveDraft() {
  try {
    const r = await api("/api/projects", { method: "POST", body: {
      name: CHART.title || "统计图草稿", kind: "chart", data: chartPayload(),
      summary: CHART.type + " · " + CHART.series.length + " 个系列",
    } });
    toast("草稿已保存：" + r.name, "ok");
  } catch (e) { toast("保存失败：" + e.message, "err"); }
}

async function chartLoadDraft() {
  if (typeof libPick === "function") {
    libPick({ kind: "chart", title: "打开图表草稿", emptyHint: "还没有保存过草稿", onPick: (doc) => {
      applyChartPayload(doc.data);
      renderChartPanel($("#dataPanel"));
      toast("已读取：" + doc.name, "ok");
    } });
    return;
  }
  try {
    const list = (await api("/api/projects?kind=chart")).projects;
    if (!list.length) return toast("还没有保存过草稿", "err");
    const m = modal('<div class="data-rows" id="projPick"></div>', { title: "选择草稿" });
    const box = $("#projPick", m.root);
    box.innerHTML = list.map((p) => '<div class="note-item" data-id="' + p.id + '"><span class="dd">📊</span><span class="tt">' +
      esc(p.name) + "<br><span class='hint'>" + esc(p.summary || "") + " · " + new Date((p.updatedAt || 0) * 1000).toLocaleString("zh-CN") + "</span></span></div>").join("");
    $$(".note-item", box).forEach((it) => it.onclick = async () => {
      const doc = await api("/api/project?id=" + it.dataset.id);
      applyChartPayload(doc.data);
      m.close();
      renderChartPanel($("#dataPanel"));
      toast("已读取：" + doc.name, "ok");
    });
  } catch (e) { toast("读取失败：" + e.message, "err"); }
}

/* ---------------------------------------------------------------- 导出工具 */
function exportCanvas(canvas, filename) {
  if (!canvas) return;
  try {
    canvas.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename.replace(/[\\/:*?"<>|]/g, "_");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, "image/png");
  } catch (e) { toast("导出失败: " + e.message, "err"); }
}

/* ---------------------------------------------------------------- 分级表导出 */
async function exportTiersPNG() {
  if (!TIERS.data) return;
  const tiers = (TIERS.data.tiers || []).filter((t) => t && t.id !== "inbox");
  if (!tiers.length) { toast("分级表还是空的", "err"); return; }
  const showNames = TIERS.showNames !== false;

  // ---- 横版固定 16:9 画布 ----
  const W = 1600, H = 900, dpr = 2;
  const cv = document.createElement("canvas");
  cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext("2d");
  c.scale(dpr, dpr);
  const bg = cssVar("--bg", "#070910");
  const text = cssVar("--text", "#e9edf7");
  const faint = cssVar("--faint", "#5f6b84");

  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  const g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, hexA(cssVar("--accent", "#7c8cff"), 0.16));
  g.addColorStop(0.6, "rgba(0,0,0,0)");
  g.addColorStop(1, hexA(cssVar("--accent", "#7c8cff"), 0.08));
  c.fillStyle = g; c.fillRect(0, 0, W, H);

  // 标题
  const padX = 46, padY = 34;
  c.textAlign = "left";
  c.fillStyle = text;
  c.font = "700 30px 'Microsoft YaHei UI','Segoe UI',sans-serif";
  c.fillText("分级表", padX, padY + 26);
  const titleW = c.measureText("分级表").width;
  c.fillStyle = faint;
  c.font = "500 14px 'Microsoft YaHei UI',sans-serif";
  c.fillText(new Date().toLocaleDateString("zh-CN") + " · DailyKit 日常工坊", padX + titleW + 20, padY + 26);

  const total = tiers.reduce((s, t) => s + (t.items || []).length, 0);
  c.textAlign = "right";
  c.fillText(total + " 个条目", W - padX, padY + 26);

  // ---- 每条分级一行，行高自动 ----
  const top = padY + 52;
  const bottom = H - 34;
  const n = tiers.length;
  const gapY = Math.max(6, Math.min(14, (bottom - top) * 0.012));
  const bandH = (bottom - top - gapY * (n - 1)) / n;
  const labelW = Math.max(84, Math.min(150, bandH * 1.15));
  const cardH = Math.max(30, bandH - 8);
  const gapX = 10;
  const startX = padX + labelW + 22;
  const availW = W - startX - padX;

  const loadImg = (src) => new Promise((res) => {
    if (!src) return res(null);
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });

  // 统一卡片宽度：按条目最多的那一行算，最宽不超过行高的 1.55 倍
  const maxItems = Math.max(1, ...tiers.map((t) => (t.items || []).length));
  const fitW = (availW - gapX * (maxItems - 1)) / maxItems;
  const cardW = Math.max(16, Math.min(cardH, fitW));   // 正方形 */


  let y = top;
  for (const t of tiers) {
    const items = t.items || [];

    // 左侧色块
    const lg = c.createLinearGradient(padX, y, padX + labelW, y + bandH);
    lg.addColorStop(0, t.color);
    lg.addColorStop(1, shade(t.color, -26));
    roundRect(c, padX, y + 4, labelW, bandH - 8, Math.min(16, bandH / 4));
    c.fillStyle = lg; c.fill();

    const fs = Math.max(13, Math.min(40, bandH * 0.42));
    c.fillStyle = "#14161d";
    c.textAlign = "center";
    c.font = "800 " + fs + "px 'Segoe UI','Microsoft YaHei UI',sans-serif";
    const cy = y + bandH / 2 + (items.length ? -6 : 0);
    c.fillText(String(t.name || ""), padX + labelW / 2, cy);
    if (items.length) {
      c.font = "600 " + Math.max(9, fs * 0.3) + "px 'Microsoft YaHei UI',sans-serif";
      c.fillStyle = "rgba(0,0,0,.55)";
      c.fillText(items.length + " 个", padX + labelW / 2, cy + fs * 0.72);
    }

    // 卡片
    let x = startX;
    for (const it of items) {
      const cyTop = y + (bandH - cardH) / 2;
      roundRect(c, x, cyTop, cardW, cardH, Math.min(10, cardW / 6));
      c.fillStyle = "rgba(255,255,255,.06)"; c.fill();
      c.strokeStyle = "rgba(255,255,255,.10)"; c.lineWidth = 1; c.stroke();

      const img = await loadImg(it.img ? "/api/media?path=" + encodeURIComponent(it.img) : "");
      if (img) {
        const capH = (showNames && cardH > 46) ? Math.min(26, cardH * 0.24) : 0;
        const iw = Math.max(1, img.width), ih = Math.max(1, img.height);
        const bw = cardW - 6, bh = cardH - 6 - (cardH > 46 ? capH : 0);
        const sc = Math.max(bw / iw, bh / ih);
        c.save();
        roundRect(c, x + 3, cyTop + 3, bw, bh, 7);
        c.clip();
        c.drawImage(img, x + 3 + (bw - iw * sc) / 2, cyTop + 3 + (bh - ih * sc) / 2, iw * sc, ih * sc);
        c.restore();
      }
      if (showNames && cardH > 46 && cardW > 54) {
        c.fillStyle = text;
        c.font = "500 " + Math.max(8, Math.min(12, cardW * 0.085)) + "px 'Microsoft YaHei UI',sans-serif";
        c.textAlign = "left";
        c.fillText(clipText(c, it.title || "", cardW - 12), x + 6, cyTop + cardH - 7);
      }
      x += cardW + gapX;
      if (x > W - padX) break;
    }
    y += bandH + gapY;
  }

  exportCanvas(cv, "分级表_" + new Date().toISOString().slice(0, 10) + ".png");
  toast("已导出横版图片", "ok");
}
