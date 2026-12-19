/* ================== 计算器 + 函数图像 ================== */
const CALC = {
  tab: "calc", src: "", deg: false, xval: 1, history: [], ans: 0, timer: null, lastResult: null,
};
const GRAPH = {
  funcs: [{ expr: "sin(x)", color: "#7c8cff" }, { expr: "x^2/8-2", color: "#ff8a3d" }],
  x0: -10, x1: 10, y0: null, y1: null, drag: null, anim: 0,
};

function renderCalc(box) {
  box.innerHTML =
    '<div class="data-tabs">' +
      '<button data-tab="calc" class="' + (CALC.tab === "calc" ? "on" : "") + '">🧮 计算器</button>' +
      '<button data-tab="graph" class="' + (CALC.tab === "graph" ? "on" : "") + '">📈 函数图像</button>' +
      '<button data-tab="flow" class="' + (CALC.tab === "flow" ? "on" : "") + '">🧩 流程</button>' +
    '</div><div id="calcPanel"></div>';
  $$(".data-tabs button", box).forEach((b) => b.onclick = () => {
    CALC.tab = b.dataset.tab;
    $$(".data-tabs button", box).forEach((x) => x.classList.toggle("on", x === b));
    paintCalc();
  });
  paintCalc();
}

function paintCalc() {
  const panel = $("#calcPanel");
  if (!panel) return;
  if (CALC.tab === "calc") paintCalculator(panel);
  else if (CALC.tab === "flow") window.renderFlow(panel);
  else paintGraph(panel);
}

/* ---------------------------------------------------------------- 计算器 */
const KEYS = [
  ["AC", "ac"], ["⌫", "back"], ["(", "ins"], [")", "ins"], ["[", "ins"], ["]", "ins"],
  ["7", "ins"], ["8", "ins"], ["9", "ins"], ["÷", "ins"], ["√", "ins"], ["x²", "ins"],
  ["4", "ins"], ["5", "ins"], ["6", "ins"], ["×", "ins"], ["sin", "ins"], ["cos", "ins"],
  ["1", "ins"], ["2", "ins"], ["3", "ins"], ["−", "ins"], ["tan", "ins"], ["ln", "ins"],
  ["0", "ins"], [".", "ins"], ["π", "ins"], ["+", "ins"], ["|x|", "ins"], ["log", "ins"],
  ["x", "ins"], ["e", "ins"], ["ans", "ins"], ["^", "ins"], ["d/dx", "ins"], ["=", "eq"],
  [">", "ins"], ["<", "ins"], ["≥", "ins"], ["≤", "ins"], ["≠", "ins"], ["%", "ins"],
  ["C(n,k)", "ins"], ["A(n,k)", "ins"], ["!", "ins"], ["mod", "ins"], ["e^", "ins"], ["floor", "ins"],
];

function paintCalculator(panel) {
  panel.innerHTML =
    '<div class="calc-layout">' +
      '<div class="card flat">' +
        '<div class="calc-display" id="calcPretty"><span class="calc-ph">上面打式子，这里显示排版后的样子</span></div>' +
        '<div class="calc-result" id="calcResult">0</div>' +
        '<textarea id="calcInput" class="calc-input" rows="2" placeholder="例如 (x+1)/(x-2)、x^2=4，或联立方程（每行一个，Shift+Enter 换行）">' + esc(CALC.src) + '</textarea>' +
        '<div class="calc-keys">' +
          KEYS.map((k) => '<button class="ck" data-k="' + k[1] + '" data-v="' + esc(k[0]) + '">' + k[0] + "</button>").join("") +
        '</div>' +
      '</div>' +
      '<aside class="calc-side">' +
        '<div class="card flat">' +
          '<h4 class="card-title">设置</h4>' +
          '<div class="setting-line"><div class="lbl">角度制<small>sin(30) 按角度算</small></div>' +
            '<div class="switch' + (CALC.deg ? " on" : "") + '" id="degSw"></div></div>' +
          '<div class="setting-line"><div class="lbl">x 的值<small>式子里有 x 时用它代入</small></div>' +
            '<input type="number" id="calcX" value="' + CALC.xval + '" style="width:84px"></div>' +
        '</div>' +
        '<div class="card flat"><h4 class="card-title">历史<span class="sub" id="histCount"></span></h4>' +
          '<div class="calc-history" id="calcHistory"></div></div>' +
        '<div class="card flat"><h4 class="card-title">支持什么</h4>' +
          '<div class="hint">+ − × ÷ ^ 括号 () [] {}<br>' +
          'sin cos tan / arcsin arccos arctan（可切角度制）<br>' +
          'ln log log2 exp sqrt cbrt abs floor ceil round sign<br>' +
          '5! 阶乘 · min max mod pow 多参数<br>' +
          '排列组合：<b>C(5,2)</b> 组合 · <b>A(5,2)</b> 排列（也可写 comb / perm）<br>' +
          '<b>diff(式子)</b> 求导 · <b>式子=式子</b> 解方程<br>' +
          '多行 = 联立方程（大括号）<br>' +
          '<b>不等式</b>：> &lt; ≥ ≤ ≠，如 2x+3&gt;7、x^2≤4、x≠3</div></div>' +
      '</aside>' +
    '</div>';

  const input = $("#calcInput");
  input.focus();
  input.oninput = () => { CALC.src = input.value; scheduleCalc(); };
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commitCalc(); }
    if (e.key === "Escape") { input.value = ""; CALC.src = ""; scheduleCalc(); }
  };
  $("#degSw").onclick = (e) => {
    CALC.deg = !CALC.deg;
    e.currentTarget.classList.toggle("on", CALC.deg);
    scheduleCalc();
  };
  $("#calcX").oninput = (e) => { CALC.xval = parseFloat(e.target.value) || 0; scheduleCalc(); };

  $$(".ck", panel).forEach((b) => b.onclick = () => {
    const kind = b.dataset.k;
    const v = b.dataset.v;
    if (kind === "ac") { input.value = ""; CALC.src = ""; scheduleCalc(); return; }
    if (kind === "back") { input.value = input.value.slice(0, -1); CALC.src = input.value; scheduleCalc(); return; }
    if (kind === "eq") { commitCalc(); return; }
    const ins = keyToText(v);
    const s = input.selectionStart == null ? input.value.length : input.selectionStart;
    const e2 = input.selectionEnd == null ? s : input.selectionEnd;
    input.value = input.value.slice(0, s) + ins.text + input.value.slice(e2);
    const caret = s + ins.text.length - (ins.back || 0);
    input.setSelectionRange(caret, caret);
    CALC.src = input.value;
    scheduleCalc();
    input.focus();
  });

  paintHistory();
  runCalc(true);
}

function keyToText(label) {
  switch (label) {
    case "÷": return { text: "/" };
    case "×": return { text: "*" };
    case "−": return { text: "-" };
    case "√": return { text: "sqrt()", back: 1 };
    case "x²": return { text: "^2" };
    case "sin": return { text: "sin()", back: 1 };
    case "cos": return { text: "cos()", back: 1 };
    case "tan": return { text: "tan()", back: 1 };
    case "ln": return { text: "ln()", back: 1 };
    case "log": return { text: "log()", back: 1 };
    case "|x|": return { text: "abs()", back: 1 };
    case "d/dx": return { text: "diff()", back: 1 };
    case "π": return { text: "pi" };
    case "C(n,k)": return { text: "C()", back: 1 };
    case "A(n,k)": return { text: "A()", back: 1 };
    case "!": return { text: "!" };
    case "mod": return { text: "mod(", back: 0 };
    case "e^": return { text: "e^", back: 0 };
    case "floor": return { text: "floor()", back: 1 };
    case "≥": return { text: ">=" };
    case "≤": return { text: "<=" };
    case "≠": return { text: "!=" };
    case "ans": return { text: "(" + (CALC.lastResult == null ? 0 : CALC.lastResult) + ")" };
    default: return { text: label };
  }
}

function scheduleCalc() {
  clearTimeout(CALC.timer);
  CALC.timer = setTimeout(() => runCalc(false), 220);
}

function runCalc(quiet) {
  const pretty = $("#calcPretty");
  const out = $("#calcResult");
  if (!pretty || !out) return;
  const src = (CALC.src || "").trim();
  if (!src) {
    pretty.innerHTML = '<span class="calc-ph">上面打式子，这里显示排版后的样子</span>';
    out.textContent = "0";
    out.className = "calc-result";
    return;
  }
  let html = "";
  try { html = MathX.preview(src); } catch (e) { html = ""; }
  pretty.innerHTML = html || '<span class="calc-ph">' + esc(src) + "</span>";

  const sys = (function () { try { return MathX.parseSystem(src); } catch (e) { throw e; } })();
  if (sys) {
    let r;
    try {
      r = MathX.solveSystem(sys, { deg: CALC.deg });
    } catch (e) {
      out.innerHTML = '<span class="calc-err">' + esc(e.message) + "</span>";
      out.className = "calc-result err";
      return;
    }
    if (r.kind === "unique") {
      const sets = (r.all && r.all.length > 1) ? r.all : [r.values];
      out.innerHTML = sets.map((vals, si) =>
        (sets.length > 1 ? '<span class="hint">解 ' + (si + 1) + "：</span>" : "") +
        r.vars.map((v, i) => esc(v) + " = <b>" + MathX.fmtNum(vals[i]) + "</b>").join("，")
      ).join("<br>");
      CALC.lastResult = r.values[0];
    } else if (r.kind === "infinite") {
      out.innerHTML = "无穷多组解";
      CALC.lastResult = NaN;
    } else if (r.kind === "none") {
      out.innerHTML = "无解";
      CALC.lastResult = NaN;
    } else if (r.kind === "under") {
      out.innerHTML = '<span class="calc-err">方程比未知数少（未知数：' + r.vars.join(", ") + "），解不唯一</span>";
    } else {
      out.innerHTML = "—";
    }
    out.className = "calc-result ok";
    return;
  }
  try {
    const eq = MathX.parseEquation(src);
    if (eq) {
      const roots = MathX.solve(eq, { lo: -100, hi: 100, deg: CALC.deg });
      if (!roots.length) {
        out.innerHTML = '<span class="calc-err">这个范围内没找到解（x ∈ [-100, 100]）</span>';
      } else {
        out.innerHTML = roots.map((r) => "x = <b>" + MathX.fmtNum(r) + "</b>").join("　或　");
        CALC.lastResult = roots[0];
      }
      out.className = "calc-result ok";
    } else {
      const ast = MathX.parse(src);
      if (ast.t === "cmp") {
        const r = MathX.solveInequality(ast, { deg: CALC.deg });
        const txt = MathX.fmtSolution(r);
        out.innerHTML = '<span class="hint">解集：</span> <b>' + esc(txt) + "</b>";
        out.className = "calc-result ok";
        return;
      }
      const v = MathX.evaluate(ast, { x: CALC.xval }, { deg: CALC.deg });
      out.innerHTML = "= <b>" + MathX.fmtNum(v) + "</b>";
      out.className = "calc-result ok";
      CALC.lastResult = v;
    }
  } catch (e) {
    if (!quiet) out.innerHTML = '<span class="calc-err">' + esc(e.message) + "</span>";
    out.className = "calc-result err";
  }
}

function commitCalc() {
  runCalc(false);
  const src = (CALC.src || "").trim();
  if (!src) return;
  const outEl = $("#calcResult");
  const val = outEl ? outEl.textContent.replace(/^=\s*/, "") : "";
  CALC.history.unshift({ src: src, val: val, at: Date.now() });
  CALC.history = CALC.history.slice(0, 30);
  paintHistory();
}

function paintHistory() {
  const box = $("#calcHistory");
  if (!box) return;
  const c = $("#histCount");
  if (c) c.textContent = CALC.history.length ? CALC.history.length + " 条" : "";
  if (!CALC.history.length) {
    box.innerHTML = '<div class="hint" style="padding:8px 2px">按 = 或回车，结果会记在这里</div>';
    return;
  }
  box.innerHTML = CALC.history.map((h, i) =>
    '<div class="hist-item" data-i="' + i + '"><div class="he">' + esc(h.src) + '</div><div class="hv">' + esc(h.val) + "</div></div>").join("");
  $$(".hist-item", box).forEach((el) => el.onclick = () => {
    const h = CALC.history[parseInt(el.dataset.i, 10)];
    CALC.src = h.src;
    const inp = $("#calcInput");
    if (inp) { inp.value = h.src; inp.focus(); }
    runCalc(true);
  });
}

/* ---------------------------------------------------------------- 函数图像 */
function paintGraph(panel) {
  panel.innerHTML =
    '<div class="graph-layout">' +
      '<div class="card flat">' +
        '<h4 class="card-title">函数<span class="sub">可写多个</span></h4>' +
        '<div id="gList"></div>' +
        '<button class="btn sm" id="gAdd" style="margin-top:10px;width:100%">＋ 添加函数</button>' +
        '<div class="hint" style="margin-top:10px">用 x 作变量，例如 sin(x)、x^2/8、1/(x-2)、diff(x^3)</div>' +
        '<div class="row" style="margin-top:12px;gap:8px">' +
          '<button class="btn sm" id="gReset">重置视图</button>' +
          '<button class="btn sm primary" id="gExport">导出图片</button>' +
        '</div>' +
        '<div class="hint" style="margin-top:10px">滚轮缩放 · 拖动平移</div>' +
      '</div>' +
      '<div class="card flat"><div class="graph-stage"><canvas id="graphCanvas"></canvas></div></div>' +
    '</div>';

  $("#gAdd").onclick = () => {
    GRAPH.funcs.push({ expr: "", color: PALETTE[GRAPH.funcs.length % PALETTE.length] });
    paintFuncs(); drawGraph();
  };
  $("#gReset").onclick = () => { GRAPH.x0 = -10; GRAPH.x1 = 10; GRAPH.y0 = null; GRAPH.y1 = null; drawGraph(); };
  $("#gExport").onclick = () => exportCanvas($("#graphCanvas"), "函数图像.png");
  paintFuncs();
  drawGraph();
  bindGraphCanvas();
}

function paintFuncs() {
  const box = $("#gList");
  if (!box) return;
  box.innerHTML = GRAPH.funcs.map((f, i) =>
    '<div class="g-row" data-i="' + i + '">' +
      '<input type="color" class="col" data-f="color" value="' + f.color + '">' +
      '<input type="text" data-f="expr" value="' + esc(f.expr) + '" placeholder="例如 sin(x)">' +
      '<button class="del" data-rm="' + i + '">×</button>' +
    "</div>").join("");
  $$("[data-f]", box).forEach((inp) => inp.oninput = () => {
    const i = parseInt(inp.closest(".g-row").dataset.i, 10);
    if (inp.dataset.f === "expr") GRAPH.funcs[i].expr = inp.value;
    else GRAPH.funcs[i].color = inp.value;
    drawGraph();
  });
  $$("[data-rm]", box).forEach((b) => b.onclick = () => {
    GRAPH.funcs.splice(parseInt(b.dataset.rm, 10), 1);
    paintFuncs(); drawGraph();
  });
}

function bindGraphCanvas() {
  const cv = $("#graphCanvas");
  if (!cv) return;
  cv.onwheel = (e) => {
    e.preventDefault();
    const r = cv.getBoundingClientRect();
    const mx = (e.clientX - r.left) / r.width, my = (e.clientY - r.top) / r.height;
    const sx = GRAPH.x0 + (GRAPH.x1 - GRAPH.x0) * mx;
    const yr = graphYRange();
    const sy = yr[1] - (yr[1] - yr[0]) * my;
    const k = e.deltaY > 0 ? 1.12 : 0.89;
    GRAPH.x0 = sx + (GRAPH.x0 - sx) * k;
    GRAPH.x1 = sx + (GRAPH.x1 - sx) * k;
    GRAPH.y0 = sy + (yr[0] - sy) * k;
    GRAPH.y1 = sy + (yr[1] - sy) * k;
    drawGraph();
  };
  cv.onpointerdown = (e) => {
    cv.setPointerCapture(e.pointerId);
    GRAPH.drag = { x: e.clientX, y: e.clientY, x0: GRAPH.x0, x1: GRAPH.x1, y0: GRAPH.y0, y1: GRAPH.y1 };
  };
  cv.onpointermove = (e) => {
    if (!GRAPH.drag) return;
    const cv2 = cv;
    const dx = (e.clientX - GRAPH.drag.x) / cv2.clientWidth;
    const dy = (e.clientY - GRAPH.drag.y) / cv2.clientHeight;
    const spanX = GRAPH.drag.x1 - GRAPH.drag.x0;
    const yr = graphYRange();
    const spanY = yr[1] - yr[0];
    GRAPH.x0 = GRAPH.drag.x0 - dx * spanX;
    GRAPH.x1 = GRAPH.drag.x1 - dx * spanX;
    GRAPH.y0 = yr[0] + dy * spanY;
    GRAPH.y1 = yr[1] + dy * spanY;
    drawGraph();
  };
  cv.onpointerup = () => { GRAPH.drag = null; };
}

function graphYRange() {
  if (GRAPH.y0 != null && GRAPH.y1 != null) return [GRAPH.y0, GRAPH.y1];
  const span = GRAPH.x1 - GRAPH.x0;
  return [-span * 0.55, span * 0.55];
}

function drawGraph() {
  const cv = $("#graphCanvas");
  if (!cv) return;
  const stage = cv.parentElement;
  const W = Math.max(320, stage.clientWidth), H = Math.max(300, stage.clientHeight);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = W + "px"; cv.style.height = H + "px";
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);

  const text = cssVar("--text", "#e9edf7");
  const faint = cssVar("--faint", "#5f6b84");
  const [y0, y1] = graphYRange();
  const x0 = GRAPH.x0, x1 = GRAPH.x1;
  const X = (x) => ((x - x0) / (x1 - x0)) * W;
  const Y = (y) => H - ((y - y0) / (y1 - y0)) * H;

  // 网格
  const spanX = x1 - x0, spanY = y1 - y0;
  const stepX = niceStep(spanX / 10), stepY = niceStep(spanY / 8);
  c.strokeStyle = "rgba(128,140,160,.16)";
  c.fillStyle = faint;
  c.font = "11px 'Segoe UI',sans-serif";
  c.textAlign = "center";
  for (let x = Math.ceil(x0 / stepX) * stepX; x <= x1; x += stepX) {
    const px = X(x);
    c.beginPath(); c.moveTo(px, 0); c.lineTo(px, H); c.stroke();
    if (Math.abs(x) > 1e-9) c.fillText(fmtTick(x), px, Y(0) + 14);
  }
  c.textAlign = "right";
  for (let y = Math.ceil(y0 / stepY) * stepY; y <= y1; y += stepY) {
    const py = Y(y);
    c.beginPath(); c.moveTo(0, py); c.lineTo(W, py); c.stroke();
    if (Math.abs(y) > 1e-9) c.fillText(fmtTick(y), X(0) - 6, py + 4);
  }

  // 坐标轴
  c.strokeStyle = "rgba(180,195,215,.55)";
  c.lineWidth = 1.5;
  if (y0 <= 0 && y1 >= 0) { c.beginPath(); c.moveTo(0, Y(0)); c.lineTo(W, Y(0)); c.stroke(); }
  if (x0 <= 0 && x1 >= 0) { c.beginPath(); c.moveTo(X(0), 0); c.lineTo(X(0), H); c.stroke(); }

  // 曲线
  const N = Math.max(400, Math.floor(W));
  GRAPH.funcs.forEach((f) => {
    if (!f.expr.trim()) return;
    let ast;
    try { ast = MathX.parse(f.expr); } catch (e) {
      c.fillStyle = "#ff6b81"; c.font = "12px 'Microsoft YaHei UI',sans-serif"; c.textAlign = "left";
      c.fillText("× " + f.expr + "： " + e.message, 12, 20 + GRAPH.funcs.indexOf(f) * 18);
      return;
    }
    c.strokeStyle = f.color;
    c.lineWidth = 2.2;
    c.lineJoin = "round";
    c.beginPath();
    let started = false;
    for (let i = 0; i <= N; i++) {
      const px = (i / N) * W;
      const x = x0 + (i / N) * spanX;
      let y;
      try { y = MathX.evaluate(ast, { x: x }, { deg: CALC.deg }); } catch (e) { y = NaN; }
      if (!isFinite(y) || Math.abs(y) > 1e7) { started = false; continue; }
      const py = Y(y);
      if (py < -H * 3 || py > H * 4) { started = false; continue; }
      if (!started) { c.moveTo(px, py); started = true; }
      else c.lineTo(px, py);
    }
    c.stroke();
  });

  // 图例
  c.textAlign = "left";
  c.font = "12px 'Consolas','Microsoft YaHei UI',sans-serif";
  let ly = 18;
  GRAPH.funcs.forEach((f) => {
    if (!f.expr.trim()) return;
    c.fillStyle = f.color;
    c.fillRect(12, ly - 9, 10, 10);
    c.fillStyle = text;
    c.fillText("y = " + f.expr, 28, ly);
    ly += 18;
  });
}

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return m * p;
}

function fmtTick(v) {
  if (Math.abs(v) < 1e-9) return "0";
  return Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2).replace(/\.?0+$/, "");
}
