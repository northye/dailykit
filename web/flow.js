/* ================= 流程 / 规则引擎（节点式） ================= */
const FLOW = {
  name: "调式转换",
  nodes: [],
  edges: [],
  sel: null,
  view: { x: 24, y: 16, k: 1 },
  drag: null,
  connect: null,
  path: [],
  lastInput: "",
  lastResult: null,
  seeded: false,
};

FLOW.history = [];
FLOW.future = [];
FLOW._touchTimer = null;

function flowSnap() { return JSON.stringify(flowPayload()); }

function flowPersist() {
  try { localStorage.setItem("dailykit.flow", flowSnap()); } catch (e) {}
}

function flowCommit() {
  if (!FLOW.history.length) { FLOW.history.push(flowSnap()); flowPersist(); flowPaintUndo(); return; }
  const s = flowSnap();
  if (s === FLOW.history[FLOW.history.length - 1]) { flowPersist(); return; }
  FLOW.history.push(s);
  if (FLOW.history.length > 80) FLOW.history.shift();
  FLOW.future.length = 0;
  flowPersist();
  flowPaintUndo();
}

function flowTouch() {
  clearTimeout(FLOW._touchTimer);
  FLOW._touchTimer = setTimeout(() => { FLOW._touchTimer = null; flowCommit(); }, 600);
}

function flowApplySnapshot(json) {
  const d = JSON.parse(json);
  FLOW.name = d.name || FLOW.name;
  FLOW.nodes = (d.nodes || []).map((n) => Object.assign({}, n, { _el: null }));
  FLOW.edges = d.edges || [];
  FLOW.sel = null;
  flowDraw();
}

function flowUndo() {
  if (FLOW.history.length < 2) { toast("没有可以撤回的操作了", ""); return; }
  FLOW.future.push(FLOW.history.pop());
  flowApplySnapshot(FLOW.history[FLOW.history.length - 1]);
  flowPersist();
  flowPaintUndo();
  toast("已撤回", "");
}

function flowRedo() {
  if (!FLOW.future.length) { toast("没有可以重做的操作了", ""); return; }
  const s = FLOW.future.pop();
  FLOW.history.push(s);
  flowApplySnapshot(s);
  flowPersist();
  flowPaintUndo();
  toast("已重做", "");
}

function flowPaintUndo() {
  const u = $("#flowUndo"), r = $("#flowRedo");
  if (u) { u.disabled = FLOW.history.length < 2; u.style.opacity = u.disabled ? 0.45 : 1; }
  if (r) { r.disabled = !FLOW.future.length; r.style.opacity = r.disabled ? 0.45 : 1; }
}

function flowRestore() {
  try {
    const raw = localStorage.getItem("dailykit.flow");
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !(d.nodes || []).length) return false;
    FLOW.name = d.name || "未命名流程";
    FLOW.nodes = d.nodes.map((n) => Object.assign({}, n, { _el: null }));
    FLOW.edges = d.edges || [];
    return true;
  } catch (e) { return false; }
}

const FLOW_TYPES = {
  start: { name: "输入", color: "#7c8cff", icon: "▶", hint: "起点，接收你输入的东西" },
  switch: { name: "判断", color: "#ff8a3d", icon: "?", hint: "按条件分支，走第一条满足的" },
  map: { name: "映射表", color: "#5ee08a", icon: "⇄", hint: "键值对照，命中就换掉" },
  random: { name: "随机", color: "#f472b6", icon: "🎲", hint: "按权重随机挑一个选项" },
  calc: { name: "计算", color: "#4fc3f7", icon: "f", hint: "数值运算 / 拼前后缀 / 查找替换" },
  output: { name: "输出", color: "#ffd166", icon: "■", hint: "终点，显示结果" },
  note: { name: "注释", color: "#94a3b8", icon: "✎", hint: "只做说明，不参与计算" },
};

const COND_MODES = [
  ["eq", "等于"], ["ne", "不等于"], ["any", "等于其中之一"],
  ["has", "包含"], ["starts", "开头是"], ["ends", "结尾是"],
  ["re", "正则匹配"], ["gt", "数值 >"], ["lt", "数值 <"], ["between", "数值区间"],
];

function flowId(p) { return p + Math.random().toString(36).slice(2, 8); }

function flowSeed() {
  const s = { id: "n_start", type: "start", x: 16, y: 150, name: "输入", color: FLOW_TYPES.start.color };
  const m = {
    id: "n_map", type: "map", x: 232, y: 92, name: "大调 → 关系小调", color: FLOW_TYPES.map.color,
    rows: [
      ["C", "a"], ["G", "e"], ["D", "b"], ["A", "#f"], ["E", "#c"], ["B", "#g"],
      ["#F", "#d"], ["#C", "#a"], ["F", "d"], ["#A", "f"], ["#D", "c"], ["#G", "#e"],
    ],
  };
  const c = { id: "n_calc", type: "calc", x: 442, y: 118, name: "加后缀", color: FLOW_TYPES.calc.color, mode: "affix", prefix: "", suffix: "小调" };
  const o = { id: "n_out", type: "output", x: 660, y: 160, name: "结果", color: FLOW_TYPES.output.color };
  FLOW.nodes = [s, m, c, o];
  FLOW.edges = [
    { id: "e1", from: { node: "n_start", port: "out" }, to: "n_map" },
    { id: "e2", from: { node: "n_map", port: "out" }, to: "n_calc" },
    { id: "e3", from: { node: "n_calc", port: "out" }, to: "n_out" },
  ];
}

/* ------------------------------------------------ 渲染 */
function renderFlow(panel) {
  if (!FLOW.nodes.length && !flowRestore()) flowSeed();
  if (!FLOW.history.length) FLOW.history = [flowSnap()];
  panel.innerHTML =
    '<div class="flow-wrap">' +
      '<div class="flow-bar">' +
        '<div class="flow-add">' +
          Object.keys(FLOW_TYPES).map((k) =>
            '<button class="btn sm" data-add="' + k + '"><i style="color:' + FLOW_TYPES[k].color + '">' + FLOW_TYPES[k].icon + '</i>' + FLOW_TYPES[k].name + '</button>').join("") +
        '</div>' +
        '<div class="spacer"></div>' +
        '<button class="btn sm" id="flowHelp">？ 使用说明</button>' +
        '<button class="btn sm" id="flowUndo" title="Ctrl+Z">↶ 撤回</button>' +
        '<button class="btn sm" id="flowRedo" title="Ctrl+Y">↷ 重做</button>' +
        '<button class="btn sm" id="flowSave">保存为…</button>' +
        '<button class="btn sm" id="flowOpen">打开…</button>' +
        '<button class="btn sm ghost" id="flowNew">清空</button>' +
      '</div>' +
      '<div class="flow-main">' +
        '<div class="flow-canvas" id="flowCanvas">' +
          '<div class="flow-layer" id="flowLayer"><svg class="flow-svg" id="flowSvg"></svg></div>' +
          '<div class="flow-empty" id="flowEmpty">拖节点到这里，或用上方按钮添加</div>' +
        '</div>' +
        '<aside class="flow-side">' +
          '<div class="card flat">' +
            '<h4 class="card-title">运行</h4>' +
            '<input type="text" id="flowInput" class="flow-input" placeholder="输入，例如 C" value="' + esc(FLOW.lastInput) + '">' +
            '<button class="btn primary" id="flowRun" style="width:100%;margin-top:8px">▶ 运行</button>' +
            '<div class="flow-result" id="flowResult"></div>' +
          '</div>' +
          '<div class="card flat" id="flowEditor"><h4 class="card-title">选中节点</h4>' +
            '<div class="hint">点画布上的节点来编辑它</div></div>' +
        '</aside>' +
      '</div>' +
    '</div>';

  $$("[data-add]", panel).forEach((b) => b.onclick = () => flowAddNode(b.dataset.add));
  $("#flowHelp").onclick = flowHelp;
  $("#flowUndo").onclick = flowUndo;
  $("#flowRedo").onclick = flowRedo;
  $("#flowSave").onclick = flowSave;
  $("#flowOpen").onclick = flowOpen;
  $("#flowNew").onclick = () => {
    if (!confirm("清空当前流程？画布上的节点和连线都会没掉")) return;
    FLOW.nodes = []; FLOW.edges = []; FLOW.sel = null;
    FLOW.lastResult = null;
    const rb = $("#flowResult");
    if (rb) rb.innerHTML = "";
    flowDraw();
    flowCommit();
  };
  $("#flowRun").onclick = () => flowRunUI();
  const inp = $("#flowInput");
  inp.onkeydown = (e) => { if (e.key === "Enter") flowRunUI(); };
  inp.oninput = () => { FLOW.lastInput = inp.value; };

  flowDraw();
  flowBindCanvas();
  flowBindKeys();
  if (FLOW.lastResult) flowPaintResult(FLOW.lastResult);
}

function flowBindKeys() {
  if (window.__flowKeys) return;
  window.__flowKeys = 1;
  document.addEventListener("keydown", (e) => {
    if (typeof App === "undefined" || App.view !== "calc" || CALC.tab !== "flow") return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    const k = (e.key || "").toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z" && !e.shiftKey) { e.preventDefault(); flowUndo(); }
    else if ((e.ctrlKey || e.metaKey) && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); flowRedo(); }
  });
}

function flowAddNode(type) {
  const t = FLOW_TYPES[type];
  const n = {
    id: flowId("n_"), type: type,
    x: 120 + Math.random() * 260, y: 80 + Math.random() * 220,
    name: t.name + (FLOW.nodes.filter((x) => x.type === type).length + 1),
    color: t.color,
  };
  if (type === "switch") n.branches = [{ id: flowId("b"), label: "条件1", mode: "eq", value: "" }];
  if (type === "map") n.rows = [["", ""]];
  if (type === "random") n.options = [{ label: "选项1", weight: 1 }, { label: "选项2", weight: 1 }];
  if (type === "calc") { n.mode = "affix"; n.prefix = ""; n.suffix = ""; }
  if (type === "note") n.text = "双击编辑说明";
  FLOW.nodes.push(n);
  FLOW.sel = n.id;
  flowDraw();
  flowCommit();
}

function flowNode(id) { return FLOW.nodes.find((n) => n.id === id); }

function flowDraw() {
  const layer = $("#flowLayer");
  if (!layer) return;
  const svg = $("#flowSvg");
  const old = $$(".flow-node", layer);
  old.forEach((el) => el.remove());

  const empty = $("#flowEmpty");
  if (empty) empty.style.display = FLOW.nodes.length ? "none" : "grid";

  FLOW.nodes.forEach((n) => {
    const el = flowNodeEl(n);
    layer.appendChild(el);
    n._el = el;
  });

  flowApplyView();
  flowDrawEdges();
  flowPaintEditor();
  flowPaintUndo();
  requestAnimationFrame(() => { flowDrawEdges(); });
}

function flowNodeEl(n) {
  const el = document.createElement("div");
  el.className = "flow-node" + (n.id === FLOW.sel ? " sel" : "") + (n.type === "note" ? " is-note" : "");
  el.style.left = n.x + "px";
  el.style.top = n.y + "px";
  el.style.borderColor = n.id === FLOW.sel ? n.color : "";
  el.dataset.id = n.id;
  el.innerHTML =
    '<div class="fn-head" style="background:' + hexA(n.color, 0.22) + ';border-bottom:1px solid ' + hexA(n.color, 0.35) + '">' +
      '<span class="fn-ico" style="background:' + n.color + '">' + FLOW_TYPES[n.type].icon + '</span>' +
      '<span class="fn-name">' + esc(n.name || FLOW_TYPES[n.type].name) + '</span>' +
      '<span class="fn-type">' + FLOW_TYPES[n.type].name + '</span>' +
    '</div>' +
    '<div class="fn-body">' + flowNodeBody(n) + '</div>';

  if (n.type !== "output" && n.type !== "note") {
    if (n.type === "switch") {
      (n.branches || []).forEach((b) => {
        const row = el.querySelector('[data-port="b' + b.id + '"]');
        if (row) row.innerHTML += '<span class="fn-port" data-out="b' + b.id + '"></span>';
      });
      const row = el.querySelector('[data-port="else"]');
      if (row) row.innerHTML += '<span class="fn-port" data-out="else"></span>';
    } else {
      el.querySelector(".fn-body").insertAdjacentHTML("beforeend", '<span class="fn-port fn-out" data-out="out"></span>');
    }
  }
  if (n.type !== "start" && n.type !== "note") {
    el.insertAdjacentHTML("beforeend", '<span class="fn-port fn-in" data-in="1"></span>');
  }

  el.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".fn-port") || e.target.closest("input,textarea,select,button")) return;
    flowSelect(n.id);
    const st = { id: n.id, ox: e.clientX, oy: e.clientY, nx: n.x, ny: n.y };
    FLOW.drag = st;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    const d = FLOW.drag;
    if (!d || d.id !== n.id) return;
    n.x = Math.max(0, d.nx + (e.clientX - d.ox) / FLOW.view.k);
    n.y = Math.max(0, d.ny + (e.clientY - d.oy) / FLOW.view.k);
    el.style.left = n.x + "px";
    el.style.top = n.y + "px";
    flowDrawEdges();
  });
  el.addEventListener("pointerup", () => {
    if (!FLOW.drag) return;
    FLOW.drag = null;
    flowCommit();
  });
  el.querySelector(".fn-head").addEventListener("dblclick", () => flowSelect(n.id));

  el.querySelectorAll("[data-out]").forEach((p) => {
    p.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      FLOW.connect = { node: n.id, port: p.dataset.out, x: e.clientX, y: e.clientY };
      const svg = $("#flowSvg");
      if (!svg.querySelector(".tmp-edge")) {
        svg.insertAdjacentHTML("beforeend", '<path class="tmp-edge" fill="none" stroke="' + n.color + '" stroke-width="2" stroke-dasharray="5 4"/>');
      }
      p.setPointerCapture(e.pointerId);
    });
    p.addEventListener("pointermove", (e) => {
      if (!FLOW.connect) return;
      const tmp = $("#flowSvg .tmp-edge");
      if (!tmp) return;
      const a = flowOutAnchor(n, FLOW.connect.port);
      const b = flowToWorld(e.clientX, e.clientY);
      tmp.setAttribute("d", flowCurve(a.x, a.y, b.x, b.y));
    });
    p.addEventListener("pointerup", (e) => {
      const tmp = $("#flowSvg .tmp-edge");
      if (tmp) tmp.remove();
      const c = FLOW.connect;
      FLOW.connect = null;
      if (!c) return;
      const tgt = document.elementFromPoint(e.clientX, e.clientY);
      const nodeEl = tgt && tgt.closest ? tgt.closest(".flow-node") : null;
      if (!nodeEl) return;
      const tid = nodeEl.dataset.id;
      if (tid === n.id) return;
      flowConnect(n.id, c.port, tid);
    });
  });

  if (n.type === "note") {
    el.querySelector(".fn-body").addEventListener("dblclick", () => {
      const v = prompt("说明文字", n.text || "");
      if (v === null) return;
      n.text = v;
      flowDraw();
    });
  }
  return el;
}

function flowNodeBody(n) {
  if (n.type === "start") return '<div class="fn-note">接收输入的起点</div>';
  if (n.type === "output") return '<div class="fn-note">显示最终结果</div>';
  if (n.type === "note") return '<div class="fn-note flow-note-text">' + esc(n.text || "").replace(/\n/g, "<br>") + "</div>";
  if (n.type === "map") {
    const rows = (n.rows || []).filter((r) => String(r[0]).trim() !== "");
    return '<div class="fn-rows">' + (rows.length
      ? rows.slice(0, 6).map((r) => '<div class="fn-row"><b>' + esc(r[0]) + '</b><span>→</span><i>' + esc(r[1]) + '</i></div>').join("")
      : '<div class="fn-note">还没写映射</div>') +
      (rows.length > 6 ? '<div class="fn-note">…共 ' + rows.length + ' 条</div>' : "") + '</div>';
  }
  if (n.type === "calc") {
    const m = n.mode;
    let txt = "";
    if (m === "affix") txt = "前后缀：" + (n.prefix || "") + "v" + (n.suffix || "");
    else if (m === "replace") txt = "替换：" + (n.find || "") + " → " + (n.to || "");
    else txt = "表达式：" + (n.expr || "v");
    return '<div class="fn-note">' + esc(txt) + '</div>';
  }
  if (n.type === "random") {
    const opts = n.options || [];
    const total = opts.reduce((a, o) => a + (Number(o.weight) > 0 ? Number(o.weight) : 1), 0);
    return '<div class="fn-rows">' + (opts.length
      ? opts.slice(0, 6).map((o) => {
          const w = Number(o.weight) > 0 ? Number(o.weight) : 1;
          return '<div class="fn-row"><b>' + esc(o.label) + '</b><span class="fn-cond">' +
            Math.round((w / total) * 100) + '%</span></div>';
        }).join("")
      : '<div class="fn-note">还没写选项</div>') +
      (opts.length > 6 ? '<div class="fn-note">…共 ' + opts.length + ' 个</div>' : "") + '</div>';
  }
  if (n.type === "switch") {
    return '<div class="fn-rows">' +
      (n.branches || []).map((b) =>
        '<div class="fn-row fn-branch" data-port="b' + b.id + '"><b>' + esc(b.label || "条件") + '</b>' +
        '<span class="fn-cond">' + flowCondText(b) + '</span></div>').join("") +
      '<div class="fn-row fn-branch fn-else" data-port="else"><b>默认</b><span class="fn-cond">都不满足时</span></div>' +
      '</div>';
  }
  return "";
}

function flowCondText(b) {
  const m = COND_MODES.find((x) => x[0] === b.mode);
  const label = m ? m[1] : b.mode;
  return label + " " + (b.value === "" ? "…" : esc(b.value));
}

function flowOutAnchor(n, port) {
  const el = n._el;
  if (!el) return { x: n.x, y: n.y };
  let node = null;
  if (port === "out") node = el.querySelector(".fn-out");
  else node = el.querySelector('[data-out="' + port + '"]');
  const r = el.getBoundingClientRect();
  const cr = $("#flowCanvas").getBoundingClientRect();
  if (node) {
    const pr = node.getBoundingClientRect();
    return {
      x: (pr.left - cr.left - FLOW.view.x) / FLOW.view.k + pr.width / 2,
      y: (pr.top - cr.top - FLOW.view.y) / FLOW.view.k + pr.height / 2,
    };
  }
  return { x: n.x + el.offsetWidth, y: n.y + el.offsetHeight / 2 };
}

function flowInAnchor(n) {
  const el = n._el;
  if (!el) return { x: n.x, y: n.y };
  const cr = $("#flowCanvas").getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return {
    x: (r.left - cr.left - FLOW.view.x) / FLOW.view.k,
    y: (r.top - cr.top - FLOW.view.y) / FLOW.view.k + r.height / 2,
  };
}

function flowCurve(x1, y1, x2, y2) {
  const dx = Math.max(50, Math.abs(x2 - x1) * 0.45);
  return "M " + x1 + " " + y1 + " C " + (x1 + dx) + " " + y1 + ", " + (x2 - dx) + " " + y2 + ", " + x2 + " " + y2;
}

function flowDrawEdges() {
  const svg = $("#flowSvg");
  if (!svg) return;
  const canvas = $("#flowCanvas");
  const w = canvas.clientWidth, h = canvas.clientHeight;
  svg.setAttribute("width", w);
  svg.setAttribute("height", h);
  svg.style.transform = "";
  svg.innerHTML = "";
  FLOW.edges.forEach((e) => {
    const s = flowNode(e.from.node), t = flowNode(e.to);
    if (!s || !t) return;
    const a = flowOutAnchor(s, e.from.port);
    const b = flowInAnchor(t);
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", flowCurve(a.x, a.y, b.x, b.y));
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", s.color || "#7c8cff");
    p.setAttribute("stroke-width", "2");
    p.setAttribute("stroke-opacity", "0.75");
    p.style.cursor = "pointer";
    p.dataset.edge = e.id;
    p.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!confirm("删除这条连线？")) return;
      FLOW.edges = FLOW.edges.filter((x) => x.id !== e.id);
      flowDraw();
      flowCommit();
    });
    svg.appendChild(p);
  });
}

function flowToWorld(cx, cy) {
  const cr = $("#flowCanvas").getBoundingClientRect();
  return { x: (cx - cr.left - FLOW.view.x) / FLOW.view.k, y: (cy - cr.top - FLOW.view.y) / FLOW.view.k };
}

function flowApplyView() {
  const layer = $("#flowLayer");
  if (layer) layer.style.transform = "translate(" + FLOW.view.x + "px," + FLOW.view.y + "px) scale(" + FLOW.view.k + ")";
}

function flowConnect(from, port, to) {
  if (FLOW.edges.some((e) => e.from.node === from && e.from.port === port && e.to === to)) return;
  FLOW.edges.push({ id: flowId("e_"), from: { node: from, port: port }, to: to });
  flowDraw();
  flowCommit();
}

function flowSelect(id) {
  FLOW.sel = id;
  $$(".flow-node").forEach((el) => {
    const n = flowNode(el.dataset.id);
    el.classList.toggle("sel", el.dataset.id === id);
    if (n) el.style.borderColor = el.dataset.id === id ? n.color : "";
  });
  flowPaintEditor();
}
/* ------------------------------------------------ 侧栏编辑器 */
function flowPaintEditor() {
  const box = $("#flowEditor");
  if (!box) return;
  const n = FLOW.sel ? flowNode(FLOW.sel) : null;
  if (!n) {
    box.innerHTML = '<h4 class="card-title">选中节点</h4><div class="hint">点画布上的节点来编辑它</div>';
    return;
  }
  let html = '<h4 class="card-title">' + FLOW_TYPES[n.type].name + '</h4>' +
    '<div class="field"><label>名称</label><input type="text" id="feName" value="' + esc(n.name || "") + '"></div>' +
    '<div class="field"><label>颜色</label><div class="fe-color">' +
      '<input type="color" id="feColor" value="' + esc(n.color || "#7c8cff") + '">' +
      '<button class="btn sm" id="feRandom">🎲 随机</button>' +
      '<div class="swatches" id="feSwatch">' +
        ["#7c8cff", "#ff8a3d", "#5ee08a", "#ffd166", "#ff5d8f", "#4fc3f7", "#a06bff"].map((c) =>
          '<div class="swatch" data-c="' + c + '" style="background:' + c + '"></div>').join("") +
      '</div></div></div>';

  if (n.type === "switch") {
    html += '<div class="field"><label>分支（从上往下匹配，第一条满足的生效）</label><div id="feBranches"></div>' +
      '<button class="btn sm" id="feAddBranch" style="margin-top:6px">＋ 添加分支</button></div>';
  } else if (n.type === "map") {
    html += '<div class="field"><label>映射表（每行 键=值，例如 C=a）</label>' +
      '<textarea id="feRows" rows="8" class="mono"></textarea></div>';
  } else if (n.type === "random") {
    html += '<div class="field"><label>选项（每行一个，可用 选项|权重 指定权重）</label>' +
      '<textarea id="feOpts" rows="7" class="mono"></textarea>' +
      '<div class="fe-tip">例：<code>一等奖|1</code>、<code>二等奖|3</code>、<code>谢谢参与|6</code><br>' +
      '不写权重就都是 1（等概率）。数字越大越容易被抽到。</div></div>';
  } else if (n.type === "calc") {
    html += '<div class="field"><label>处理方式</label><select id="feMode">' +
      '<option value="expr">数值表达式（推荐）</option><option value="affix">加前后缀</option><option value="replace">查找替换</option>' +
      '</select></div><div id="feCalcFields"></div>' +
      '<div class="fe-tip">' +
        '<b>数值表达式</b>：v 就是当前值，例如 <code>v*2+1</code>、<code>sqrt(v)</code>、<code>round(v*9/5+32)</code><br>' +
        '支持 + − × ÷ ^ 根号 abs sin cos tan ln log min max round floor ceil<br>' +
        '<b>加前后缀</b>：结果 = 前缀 + 值 + 后缀（拼单位、拼文字最方便）<br>' +
        '<b>查找替换</b>：把值里的指定文字换掉' +
      '</div>';
  } else if (n.type === "note") {
    html += '<div class="field"><label>说明文字</label><textarea id="feNote" rows="5"></textarea></div>';
  }

  html += '<button class="btn danger" id="feDel" style="width:100%;margin-top:10px">删除这个节点</button>';
  box.innerHTML = html;

  $("#feName").oninput = (e) => {
    n.name = e.target.value;
    const el = n._el && n._el.querySelector(".fn-name");
    if (el) el.textContent = n.name || FLOW_TYPES[n.type].name;
    flowTouch();
  };
  $("#feColor").oninput = (e) => { flowSetColor(n, e.target.value); flowTouch(); };
  $("#feRandom").onclick = () => { flowSetColor(n, flowRandomColor()); flowCommit(); };
  $$("#feSwatch .swatch").forEach((s) => s.onclick = () => flowSetColor(n, s.dataset.c));
  $("#feDel").onclick = () => {
    if (!confirm("删除节点「" + (n.name || FLOW_TYPES[n.type].name) + "」及其连线？")) return;
    FLOW.nodes = FLOW.nodes.filter((x) => x.id !== n.id);
    FLOW.edges = FLOW.edges.filter((e) => e.from.node !== n.id && e.to !== n.id);
    FLOW.sel = null;
    flowDraw();
    flowCommit();
  };

  if (n.type === "switch") {
    const paintBranches = () => {
      const box2 = $("#feBranches");
      if (!box2) return;
      box2.innerHTML = (n.branches || []).map((b) =>
        '<div class="fe-branch" data-b="' + b.id + '">' +
          '<input type="text" class="b-label" value="' + esc(b.label || "") + '" placeholder="分支名" style="width:70px">' +
          '<select class="b-mode">' + COND_MODES.map((m) =>
            '<option value="' + m[0] + '"' + (b.mode === m[0] ? " selected" : "") + '>' + m[1] + '</option>').join("") + '</select>' +
          '<input type="text" class="b-val" value="' + esc(b.value || "") + '" placeholder="值" style="flex:1;min-width:0">' +
          '<button class="b-del" title="删除">×</button>' +
        '</div>').join("");
      $$(".fe-branch", box2).forEach((row) => {
        const b = n.branches.find((x) => x.id === row.dataset.b);
        row.querySelector(".b-label").oninput = (e) => { b.label = e.target.value; flowNodeQuickRefresh(n); flowTouch(); };
        row.querySelector(".b-mode").onchange = (e) => { b.mode = e.target.value; flowNodeQuickRefresh(n); flowCommit(); };
        row.querySelector(".b-val").oninput = (e) => { b.value = e.target.value; flowNodeQuickRefresh(n); flowTouch(); };
        row.querySelector(".b-del").onclick = () => {
          n.branches = n.branches.filter((x) => x.id !== b.id);
          FLOW.edges = FLOW.edges.filter((e) => !(e.from.node === n.id && e.from.port === "b" + b.id));
          paintBranches();
          flowDraw();
          flowCommit();
        };
      });
    };
    paintBranches();
    $("#feAddBranch").onclick = () => {
      n.branches.push({ id: flowId("b"), label: "条件" + (n.branches.length + 1), mode: "eq", value: "" });
      paintBranches();
      flowDraw();
      flowCommit();
    };
  }

  if (n.type === "random") {
    const ta = $("#feOpts");
    if (ta) {
      ta.value = (n.options || []).map((o) => o.label + (o.weight != null && o.weight !== "" ? "|" + o.weight : "")).join("\n");
      ta.oninput = () => {
        n.options = ta.value.split("\n").map((line) => {
          const i = line.indexOf("|");
          if (i < 0) return { label: line.trim(), weight: 1 };
          return { label: line.slice(0, i).trim(), weight: parseFloat(line.slice(i + 1)) || 1 };
        }).filter((o) => o.label !== "");
        flowNodeQuickRefresh(n);
        flowTouch();
      };
    }
  }

  if (n.type === "map") {
    const ta = $("#feRows");
    ta.value = (n.rows || []).map((r) => r[0] + "=" + r[1]).join("\n");
    ta.oninput = () => {
      n.rows = ta.value.split("\n").map((line) => {
        const i = line.indexOf("=");
        return i < 0 ? [line.trim(), ""] : [line.slice(0, i).trim(), line.slice(i + 1).trim()];
      }).filter((r) => r[0] !== "" || r[1] !== "");
      flowNodeQuickRefresh(n);
      flowTouch();
    };
  }

  if (n.type === "calc") {
    $("#feMode").value = n.mode || "affix";
    const paintCalc = () => {
      const f = $("#feCalcFields");
      if (!f) return;
      if (n.mode === "affix") {
        f.innerHTML = '<div class="field"><label>前缀</label><input type="text" id="fePre" value="' + esc(n.prefix || "") + '"></div>' +
          '<div class="field"><label>后缀</label><input type="text" id="feSuf" value="' + esc(n.suffix || "") + '"></div>';
        $("#fePre").oninput = (e) => { n.prefix = e.target.value; flowNodeQuickRefresh(n); flowTouch(); };
        $("#feSuf").oninput = (e) => { n.suffix = e.target.value; flowNodeQuickRefresh(n); flowTouch(); };
      } else if (n.mode === "replace") {
        f.innerHTML = '<div class="field"><label>查找</label><input type="text" id="feFind" value="' + esc(n.find || "") + '"></div>' +
          '<div class="field"><label>换成</label><input type="text" id="feTo" value="' + esc(n.to || "") + '"></div>';
        $("#feFind").oninput = (e) => { n.find = e.target.value; flowNodeQuickRefresh(n); flowTouch(); };
        $("#feTo").oninput = (e) => { n.to = e.target.value; flowNodeQuickRefresh(n); flowTouch(); };
      } else {
        f.innerHTML = '<div class="field"><label>表达式（v 是数值）</label><input type="text" id="feExpr" value="' + esc(n.expr || "v") + '" placeholder="v*2+1"></div>';
        $("#feExpr").oninput = (e) => { n.expr = e.target.value; flowNodeQuickRefresh(n); flowTouch(); };
      }
    };
    paintCalc();
    $("#feMode").onchange = (e) => { n.mode = e.target.value; paintCalc(); flowNodeQuickRefresh(n); flowCommit(); };
  }

  if (n.type === "note") {
    const ta = $("#feNote");
    ta.value = n.text || "";
    ta.oninput = () => { n.text = ta.value; flowNodeQuickRefresh(n); flowTouch(); };
  }
}

function flowNodeQuickRefresh(n) {
  if (!n._el) return;
  const body = n._el.querySelector(".fn-body");
  if (body) {
    body.innerHTML = flowNodeBody(n);
    if (n.type !== "note") {
      body.insertAdjacentHTML("beforeend", '<span class="fn-port fn-out" data-out="out"></span>');
      if (n.type === "switch") {
        (n.branches || []).forEach((b) => {
          const row = body.querySelector('[data-port="b' + b.id + '"]');
          if (row) row.insertAdjacentHTML("beforeend", '<span class="fn-port" data-out="b' + b.id + '"></span>');
        });
        const er = body.querySelector('[data-port="else"]');
        if (er) er.insertAdjacentHTML("beforeend", '<span class="fn-port" data-out="else"></span>');
      }
      body.querySelectorAll("[data-out]").forEach((p) => flowBindPort(n, p));
    }
  }
  flowDrawEdges();
}

function flowBindPort(n, p) {
  p.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    FLOW.connect = { node: n.id, port: p.dataset.out, x: e.clientX, y: e.clientY };
    const svg = $("#flowSvg");
    if (svg && !svg.querySelector(".tmp-edge")) {
      svg.insertAdjacentHTML("beforeend", '<path class="tmp-edge" fill="none" stroke="' + n.color + '" stroke-width="2" stroke-dasharray="5 4"/>');
    }
    p.setPointerCapture(e.pointerId);
  });
  p.addEventListener("pointermove", (e) => {
    if (!FLOW.connect) return;
    const tmp = $("#flowSvg .tmp-edge");
    if (!tmp) return;
    const a = flowOutAnchor(n, FLOW.connect.port);
    const b = flowToWorld(e.clientX, e.clientY);
    tmp.setAttribute("d", flowCurve(a.x, a.y, b.x, b.y));
  });
  p.addEventListener("pointerup", (e) => {
    const tmp = $("#flowSvg .tmp-edge");
    if (tmp) tmp.remove();
    const c = FLOW.connect;
    FLOW.connect = null;
    if (!c) return;
    const tgt = document.elementFromPoint(e.clientX, e.clientY);
    const nodeEl = tgt && tgt.closest ? tgt.closest(".flow-node") : null;
    if (!nodeEl) return;
    if (nodeEl.dataset.id === n.id) return;
    flowConnect(n.id, c.port, nodeEl.dataset.id);
  });
}

function flowSetColor(n, color) {
  n.color = color;
  const el = n._el;
  if (el) {
    el.style.borderColor = n.id === FLOW.sel ? color : "";
    const head = el.querySelector(".fn-head");
    head.style.background = hexA(color, 0.22);
    head.style.borderBottom = "1px solid " + hexA(color, 0.35);
    const ico = el.querySelector(".fn-ico");
    if (ico) ico.style.background = color;
  }
  const ci = $("#feColor");
  if (ci) ci.value = color;
  flowDrawEdges();
}

function flowRandomColor() {
  const h = Math.floor(Math.random() * 360), s = 62 + Math.random() * 26, l = 56 + Math.random() * 14;
  const a = (s * Math.min(l, 100 - l)) / 100;
  const f = (k) => {
    const k2 = (k + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k2 - 3, 9 - k2, 1));
    return Math.round(255 * (c / 100)).toString(16).padStart(2, "0");
  };
  return "#" + f(0) + f(8) + f(4);
}

/* ------------------------------------------------ 运行 */
function flowNum(v) {
  const n = Number(String(v).trim());
  return isNaN(n) ? NaN : n;
}

function flowTest(b, v) {
  const s = String(v == null ? "" : v).trim();
  const t = String(b.value == null ? "" : b.value).trim();
  switch (b.mode) {
    case "eq": return s === t;
    case "ne": return s !== t;
    case "any": return t.split(/[,，\s]+/).filter(Boolean).indexOf(s) >= 0;
    case "has": return t !== "" && s.indexOf(t) >= 0;
    case "starts": return t !== "" && s.indexOf(t) === 0;
    case "ends": return t !== "" && s.slice(-t.length) === t;
    case "re": try { return new RegExp(t, "i").test(s); } catch (e) { return false; }
    case "gt": { const a = flowNum(s), c = flowNum(t); return !isNaN(a) && !isNaN(c) && a > c; }
    case "lt": { const a = flowNum(s), c = flowNum(t); return !isNaN(a) && !isNaN(c) && a < c; }
    case "between": {
      const parts = t.split(/[,，~\-–]/).map((x) => flowNum(x)).filter((x) => !isNaN(x));
      const a = flowNum(s);
      return parts.length >= 2 && !isNaN(a) && a >= Math.min(parts[0], parts[1]) && a <= Math.max(parts[0], parts[1]);
    }
    default: return false;
  }
}

function flowEvaluate(input) {
  const start = FLOW.nodes.filter((n) => n.type === "start")[0];
  if (!start) return { ok: false, reason: "没有「输入」节点", path: [] };
  let node = start, value = input;
  const path = [];
  for (let guard = 0; guard < 200; guard++) {
    path.push({ node: node, value: value });
    if (node.type === "output") return { ok: true, value: value, path: path, out: node };
    let port = "out";
    if (node.type === "switch") {
      const hit = (node.branches || []).filter((b) => flowTest(b, value))[0];
      port = hit ? "b" + hit.id : "else";
      if (hit) path[path.length - 1].branch = hit;
    } else if (node.type === "random") {
      const opts = node.options || [];
      if (opts.length) {
        const ws = opts.map((o) => (Number(o.weight) > 0 ? Number(o.weight) : 1));
        const total = ws.reduce((a, b) => a + b, 0);
        let r = Math.random() * total;
        let idx = opts.length - 1;
        for (let i = 0; i < opts.length; i++) { r -= ws[i]; if (r <= 0) { idx = i; break; } }
        value = opts[idx].label;
        path[path.length - 1].branch = { label: "抽中：" + opts[idx].label };
      }
    } else if (node.type === "map") {
      const key = String(value).trim();
      const row = (node.rows || []).filter((r) => String(r[0]).trim() === key)[0];
      if (row) value = row[1];
    } else if (node.type === "calc") {
      try {
        if (node.mode === "affix") value = (node.prefix || "") + value + (node.suffix || "");
        else if (node.mode === "replace") {
          const f = node.find || "";
          value = f ? String(value).split(f).join(node.to || "") : value;
        } else {
          const n = flowNum(value);
          if (isNaN(n)) throw new Error("「" + value + "」不是数字");
          value = MathX.fmtNum(MathX.evaluate(MathX.parse(node.expr || "v"), { v: n }, {}));
        }
      } catch (e) {
        return { ok: false, reason: "「" + (node.name || "转换") + "」出错：" + e.message, path: path };
      }
    }
    const edge = FLOW.edges.filter((e) => e.from.node === node.id && e.from.port === port)[0];
    if (!edge) {
      return {
        ok: false,
        reason: node.type === "switch"
          ? "「" + (node.name || "判断") + "」没有匹配的分支，也没接默认线"
          : "「" + (node.name || "节点") + "」后面没有连线",
        path: path,
      };
    }
    const next = flowNode(edge.to);
    if (!next) return { ok: false, reason: "连线指向的节点不存在", path: path };
    node = next;
  }
  return { ok: false, reason: "流程绕圈了（超过 200 步）", path: path };
}

function flowRunUI() {
  const inp = $("#flowInput");
  const v = inp ? inp.value : FLOW.lastInput;
  FLOW.lastInput = v;
  const res = flowEvaluate(v);
  FLOW.lastResult = res;
  flowPaintResult(res);
}

function flowPaintResult(res) {
  const box = $("#flowResult");
  if (!box) return;
  if (!res) { box.innerHTML = ""; return; }
  const pathHtml = (res.path || []).map((p, i) =>
    '<div class="fw-step' + (i === res.path.length - 1 ? " last" : "") + '">' +
      '<i style="background:' + p.node.color + '"></i>' +
      '<span class="fw-n">' + esc(p.node.name || FLOW_TYPES[p.node.type].name) + '</span>' +
      '<span class="fw-v">' + esc(String(p.value)) + '</span>' +
      (p.branch ? '<span class="fw-b">' + esc(p.branch.label || "命中") + '</span>' : "") +
    '</div>').join("");
  box.innerHTML =
    (res.ok
      ? '<div class="fw-out"><span>结果</span><b>' + esc(String(res.value)) + '</b></div>'
      : '<div class="fw-out err"><span>没走通</span><b>' + esc(res.reason || "") + '</b></div>') +
    '<div class="fw-path">' + pathHtml + '</div>';
}

/* ------------------------------------------------ 保存 / 打开 */
function flowPayload() {
  return {
    name: FLOW.name || "未命名流程",
    nodes: FLOW.nodes.map((n) => {
      const o = { id: n.id, type: n.type, x: n.x, y: n.y, name: n.name, color: n.color };
      if (n.rows) o.rows = n.rows;
      if (n.branches) o.branches = n.branches;
      if (n.text) o.text = n.text;
      if (n.options) o.options = n.options;
      ["mode", "prefix", "suffix", "find", "to", "expr"].forEach((k) => { if (n[k] != null) o[k] = n[k]; });
      return o;
    }),
    edges: FLOW.edges,
  };
}

async function flowSave() {
  try {
    const name = prompt("流程名字", FLOW.name || "未命名流程");
    if (name === null) return;
    FLOW.name = name.trim() || FLOW.name;
    const r = await api("/api/projects", { method: "POST", body: {
      name: FLOW.name, kind: "flow", data: flowPayload(),
      summary: FLOW.nodes.length + " 个节点 · " + FLOW.edges.length + " 条连线",
    } });
    flowPersist();
    toast("流程已保存：" + r.name + "（下次从「打开…」里选）", "ok");
  } catch (e) { toast("保存失败：" + e.message, "err"); }
}

async function flowOpen() {
  if (typeof libPick === "function") {
    libPick({ kind: "flow", title: "打开流程", emptyHint: "还没有保存过流程", onPick: (doc) => {
      const d = doc.data || {};
      FLOW.name = d.name || doc.name;
      FLOW.nodes = (d.nodes || []).map((n) => Object.assign({}, n, { _el: null }));
      FLOW.edges = d.edges || [];
      FLOW.sel = null;
      FLOW.history = [];
      renderFlow($("#calcPanel"));
      flowCommit();
      toast("已打开：" + doc.name, "ok");
    } });
    return;
  }
  try {
    const list = (await api("/api/projects?kind=flow")).projects;
    if (!list.length) return toast("还没有保存过流程", "err");
    const m = modal('<div class="data-rows" id="flowPick"></div>', { title: "打开流程" });
    const box = $("#flowPick", m.root);
    box.innerHTML = list.map((p) => '<div class="note-item" data-id="' + p.id + '"><span class="dd">◈</span>' +
      '<span class="tt">' + esc(p.name) + "<br><span class='hint'>" + esc(p.summary || "") + "</span></span></div>").join("");
    $$(".note-item", box).forEach((it) => it.onclick = async () => {
      const doc = await api("/api/project?id=" + it.dataset.id);
      const d = doc.data || {};
      FLOW.name = d.name || doc.name;
      FLOW.nodes = (d.nodes || []).map((n) => Object.assign({}, n, { _el: null }));
      FLOW.edges = d.edges || [];
      FLOW.sel = null;
      m.close();
      FLOW.history = [];
      renderFlow($("#calcPanel"));
      flowCommit();
      toast("已打开：" + doc.name, "ok");
    });
  } catch (e) { toast("读取失败：" + e.message, "err"); }
}

/* ------------------------------------------------ 画布交互 */
function flowBindCanvas() {
  const canvas = $("#flowCanvas");
  if (!canvas || canvas.dataset.bound) return;
  canvas.dataset.bound = "1";
  let pan = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".flow-node") || e.target.closest("path")) return;
    pan = { x: e.clientX, y: e.clientY, vx: FLOW.view.x, vy: FLOW.view.y };
    canvas.setPointerCapture(e.pointerId);
    flowSelect(null);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pan) return;
    FLOW.view.x = pan.vx + (e.clientX - pan.x);
    FLOW.view.y = pan.vy + (e.clientY - pan.y);
    flowApplyView();
  });
  canvas.addEventListener("pointerup", () => { pan = null; });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const k0 = FLOW.view.k;
    const k = Math.min(1.6, Math.max(0.4, k0 * (e.deltaY > 0 ? 0.92 : 1.08)));
    FLOW.view.x = mx - ((mx - FLOW.view.x) / k0) * k;
    FLOW.view.y = my - ((my - FLOW.view.y) / k0) * k;
    FLOW.view.k = k;
    flowApplyView();
  }, { passive: false });
}

/* ------------------------------------------------ 使用说明 */
function flowHelp() {
  const H = [];
  H.push('<div class="help-body">');
  H.push('<h4>这是什么</h4>');
  H.push('把一串判断画成图。给「输入」一个值，它会沿着连线一路处理，最后在「输出」停下并给出答案。');
  H.push('<div class="help-card">适合做：调式对照、评分规则、分类打标签、单位换算、报修流程这类「看情况选一条路」的事。</div>');

  H.push('<h4>两个基本概念</h4>');
  H.push('<ul>');
  H.push('<li><b>节点</b>：一个处理步骤，就是画布上的方块。点它可以改名、改颜色。</li>');
  H.push('<li><b>连线</b>：值往哪走。<b>从节点右侧的小圆点按住，拖到另一个节点上松手</b>就连上了。点一下线可以删掉。</li>');
  H.push('</ul>');

  H.push('<h4>六种节点</h4>');
  H.push('<div class="help-card"><b>▶ 输入</b><br>整个流程的入口，接收你输入的文字或数字。一个流程用一个就够了。</div>');

  H.push('<div class="help-card"><b>f 计算</b>（就是你找的计算模块，以前叫「转换」，现在改名了）<br>' +
    '对当前值做运算，三种方式：<br>' +
    '① <b>数值表达式</b>：<code>v</code> 代表当前值，直接写公式。<br>' +
    '&nbsp;&nbsp;例：<code>v*2+1</code> 翻倍加一；<code>sqrt(v)</code> 开根号；<code>round((v-32)*5/9)</code> 华氏转摄氏；<code>min(v,100)</code> 封顶 100。<br>' +
    '&nbsp;&nbsp;能用：+ − × ÷ ^ 根号 abs sin cos tan ln log round floor ceil min max<br>' +
    '② <b>加前后缀</b>：结果 = 前缀 + 值 + 后缀。例：后缀填「分」，输入 90 得到 90分。<br>' +
    '③ <b>查找替换</b>：把值里的某段文字换掉。例：把「#」换成「♯」。</div>');

  H.push('<div class="help-card"><b>? 判断</b><br>多个分支，<b>从上往下比，走第一条满足的</b>；都不满足就走「默认」那条线。<br>' +
    '条件有 10 种：等于、不等于、<b>等于其中之一</b>（填 <code>C,G,D</code> 一次匹配多个）、包含、开头是、结尾是、正则、数值大于、数值小于、数值区间（填 <code>1,10</code>）。<br>' +
    '每个分支右侧都有自己的小圆点，各连各的。</div>');

  H.push('<div class="help-card"><b>⇄ 映射表</b><br>一行一个 <code>键=值</code>，值<b>完全等于</b>键就替换成值，没命中原样往下传。<br>' +
    '例：<code>C=a</code>、<code>G=e</code> —— 这就是「查表」型规则的写法，比一堆判断分支省事。</div>');

  H.push('<div class="help-card"><b>■ 输出</b><br>终点，显示最终结果。一个流程有几个输出都行，走哪个显示哪个。</div>');
  H.push('<div class="help-card"><b>✎ 注释</b><br>纯写字用的便签，不参与计算。双击改文字。</div>');

  H.push('<h4>三个完整例子</h4>');
  H.push('<div class="help-card">① 大调 → 关系小调（默认就摆好了一个）<br>' +
    '输入 <code>C</code> → 映射表把 <code>C</code> 换成 <code>a</code> → 计算加后缀「小调」 → 输出 <b>a小调</b></div>');
  H.push('<div class="help-card">② 温度换算<br>' +
    '输入 <code>212</code> → 计算填表达式 <code>round((v-32)*5/9)</code> → 输出 <b>100</b><br>' +
    '想加单位，后面再接一个计算：后缀填「°C」。</div>');
  H.push('<div class="help-card">③ 打分分档<br>' +
    '输入 <code>85</code> → 判断：<br>' +
    '&nbsp;&nbsp;分支「优秀」 数值大于 89 → 连到输出「A」<br>' +
    '&nbsp;&nbsp;分支「及格」 数值大于 59 → 连到输出「B」<br>' +
    '&nbsp;&nbsp;默认 → 连到输出「C」</div>');

  H.push('<h4>操作速查</h4>');
  H.push('<ul>');
  H.push('<li>拖动节点：按住方块拖；移动画布：拖空白处；缩放：滚轮</li>');
  H.push('<li>删节点：选中后在右侧面板点「删除这个节点」；删线：点那条线</li>');
  H.push('<li>颜色：右侧面板色块 / 取色器 / 🎲 随机</li>');
  H.push('<li><b>Ctrl+Z 撤回</b>，<b>Ctrl+Y 重做</b>（点错了随时退）</li>');
  H.push('<li>改动会<b>自动保存</b>，下次打开自动恢复；想存多个版本用「保存为…」，以后从「打开…」里选</li>');
  H.push('</ul>');

  H.push('<h4>运行和排错</h4>');
  H.push('<ul>');
  H.push('<li>右上角输入值，点「运行」（或按回车）</li>');
  H.push('<li>下面会列出<b>每一步的名字和当时的值</b>，在哪一步变了样一眼能看出来</li>');
  H.push('<li>如果显示「没走通」，会说明是哪个节点没接线、或者哪个判断没有匹配的分支</li>');
  H.push('</ul>');
  H.push('</div>');

  const m = modal(H.join(""), {
    title: "流程 · 使用说明",
    wide: true,
    footer: '<div class="spacer"></div><button class="btn primary" id="helpOk">知道了</button>',
  });
  const btn = m.root.querySelector("#helpOk");
  if (btn) btn.onclick = m.close;
}
