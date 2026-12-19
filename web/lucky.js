/* ================== 随机抽奖（转盘 / 直接生成） ================== */
const LUCKY = {
  mode: "wheel",
  items: [{ label: "一等奖", weight: 1 }, { label: "二等奖", weight: 3 }, { label: "谢谢参与", weight: 6 }],
  angle: 0,
  busy: false,
  history: [],
  raf: 0,
};

const LUCKY_COLORS = ["#7c8cff", "#ff8a3d", "#5ee08a", "#ffd166", "#ff5d8f", "#4fc3f7", "#a06bff", "#22d3ee"];

function luckyLoad() {
  try {
    const raw = localStorage.getItem("dailykit.lucky");
    if (!raw) return;
    const d = JSON.parse(raw);
    if (d.items && d.items.length) LUCKY.items = d.items;
    if (d.mode) LUCKY.mode = d.mode;
    if (d.history) LUCKY.history = d.history;
  } catch (e) {}
}

function luckySave() {
  try {
    localStorage.setItem("dailykit.lucky", JSON.stringify({
      mode: LUCKY.mode, items: LUCKY.items, history: LUCKY.history.slice(0, 12),
    }));
  } catch (e) {}
}

function luckyCardHTML() {
  return '<div class="card"><h4 class="card-title">🎲 随机抽奖<span class="sub">按权重</span></h4>' +
    '<div class="seg" id="luckyMode" style="margin-bottom:10px">' +
      '<button data-m="wheel" class="' + (LUCKY.mode === "wheel" ? "on" : "") + '">转盘</button>' +
      '<button data-m="instant" class="' + (LUCKY.mode === "instant" ? "on" : "") + '">直接生成</button>' +
    '</div>' +
    '<div class="field"><label>选项（每行一个，可用 选项|权重）</label>' +
      '<textarea id="luckyItems" rows="5" class="mono"></textarea></div>' +
    '<div class="lucky-stage' + (LUCKY.mode === "instant" ? " hide" : "") + '" id="luckyStage">' +
      '<canvas id="luckyWheel"></canvas>' +
    '</div>' +
    '<button class="btn primary" id="luckyGo" style="width:100%;margin-top:10px">开始抽奖</button>' +
    '<div class="lucky-result" id="luckyResult"></div>' +
    '<div class="lucky-hist" id="luckyHist"></div>' +
    '<div class="hint" style="margin-top:8px">权重越大越容易被抽中；不写权重就是等概率。结果会记在下面。</div>' +
  '</div>';
}

function luckyBind() {
  luckyLoad();
  const ta = $("#luckyItems");
  if (!ta) return;
  ta.value = LUCKY.items.map((o) => o.label + "|" + (o.weight == null ? 1 : o.weight)).join("\n");
  ta.oninput = () => {
    LUCKY.items = ta.value.split("\n").map((line) => {
      const i = line.indexOf("|");
      if (i < 0) return { label: line.trim(), weight: 1 };
      return { label: line.slice(0, i).trim(), weight: Math.max(0, parseFloat(line.slice(i + 1)) || 1) };
    }).filter((o) => o.label);
    luckySave();
    luckyDraw();
    luckyPaintHist();
  };

  $$("#luckyMode button").forEach((b) => b.onclick = () => {
    LUCKY.mode = b.dataset.m;
    $$("#luckyMode button").forEach((x) => x.classList.toggle("on", x === b));
    const st = $("#luckyStage");
    if (st) st.classList.toggle("hide", LUCKY.mode === "instant");
    luckySave();
    if (LUCKY.mode === "wheel") luckyDraw();
  });

  $("#luckyGo").onclick = luckyGo;
  luckyDraw();
  luckyPaintHist();
}

function luckyPickIndex() {
  const ws = LUCKY.items.map((o) => (Number(o.weight) > 0 ? Number(o.weight) : 1));
  const total = ws.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < ws.length; i++) {
    r -= ws[i];
    if (r <= 0) return i;
  }
  return LUCKY.items.length - 1;
}

function luckyDraw() {
  const cv = $("#luckyWheel");
  if (!cv) return;
  const items = LUCKY.items;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const S = 240;
  cv.width = S * dpr; cv.height = S * dpr;
  cv.style.width = S + "px"; cv.style.height = S + "px";
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, S, S);
  const cx = S / 2, cy = S / 2, R = S / 2 - 8;

  if (!items.length) {
    c.fillStyle = "rgba(140,150,170,.5)";
    c.font = "13px 'Microsoft YaHei UI',sans-serif";
    c.textAlign = "center";
    c.fillText("先写几个选项", cx, cy);
    return;
  }

  const ws = items.map((o) => (Number(o.weight) > 0 ? Number(o.weight) : 1));
  const total = ws.reduce((a, b) => a + b, 0);
  let a0 = 0;
  items.forEach((o, i) => {
    const span = (ws[i] / total) * Math.PI * 2;
    c.beginPath();
    c.moveTo(cx, cy);
    c.arc(cx, cy, R, a0 + LUCKY.angle, a0 + span + LUCKY.angle);
    c.closePath();
    c.fillStyle = LUCKY_COLORS[i % LUCKY_COLORS.length];
    c.fill();
    c.strokeStyle = "rgba(0,0,0,.15)";
    c.lineWidth = 1.5;
    c.stroke();

    c.save();
    c.translate(cx, cy);
    c.rotate(a0 + span / 2 + LUCKY.angle);
    c.textAlign = "right";
    c.fillStyle = "#fff";
    c.font = "600 12px 'Microsoft YaHei UI',sans-serif";
    const label = o.label.length > 8 ? o.label.slice(0, 8) + "…" : o.label;
    c.fillText(label, R - 10, 4);
    c.restore();

    a0 += span;
  });

  c.beginPath();
  c.arc(cx, cy, 26, 0, Math.PI * 2);
  c.fillStyle = "#12161f";
  c.fill();
  c.strokeStyle = "rgba(255,255,255,.18)";
  c.lineWidth = 2;
  c.stroke();

  // 指针
  c.beginPath();
  c.moveTo(cx, cy - R + 4);
  c.lineTo(cx - 9, cy - R - 14);
  c.lineTo(cx + 9, cy - R - 14);
  c.closePath();
  c.fillStyle = "#ff5d5f";
  c.fill();
  c.strokeStyle = "rgba(0,0,0,.25)";
  c.stroke();
}

function luckyGo() {
  if (LUCKY.busy || !LUCKY.items.length) {
    if (!LUCKY.items.length) toast("先写几个选项", "err");
    return;
  }
  const idx = luckyPickIndex();
  const label = LUCKY.items[idx].label;
  if (LUCKY.mode === "instant") {
    LUCKY.busy = true;
    const box = $("#luckyResult");
    let n = 0;
    const timer = setInterval(() => {
      const r = LUCKY.items[Math.floor(Math.random() * LUCKY.items.length)];
      if (box) box.innerHTML = '<div class="lr-rolling">' + esc(r.label) + "</div>";
      if (++n > 10) {
        clearInterval(timer);
        luckyFinish(label);
      }
    }, 60);
    return;
  }

  // 转盘：算出让中奖扇区对准指针的角度
  const ws = LUCKY.items.map((o) => (Number(o.weight) > 0 ? Number(o.weight) : 1));
  const total = ws.reduce((a, b) => a + b, 0);
  let start = 0;
  for (let i = 0; i < idx; i++) start += (ws[i] / total) * Math.PI * 2;
  const span = (ws[idx] / total) * Math.PI * 2;
  const center = start + span / 2;
  const desired = -Math.PI / 2 - center;
  const cur = LUCKY.angle;
  let delta = (desired - cur) % (Math.PI * 2);
  if (delta < 0) delta += Math.PI * 2;
  const target = cur + delta + Math.PI * 2 * 5;
  const dur = 3600;
  const t0 = performance.now();
  LUCKY.busy = true;
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - t, 3);
    LUCKY.angle = cur + (target - cur) * e;
    luckyDraw();
    if (t < 1) {
      LUCKY.raf = requestAnimationFrame(step);
    } else {
      LUCKY.angle = target % (Math.PI * 2);
      luckyDraw();
      luckyFinish(label);
    }
  };
  LUCKY.raf = requestAnimationFrame(step);
}

function luckyFinish(label) {
  LUCKY.busy = false;
  LUCKY.history.unshift({ label: label, at: Date.now() });
  LUCKY.history = LUCKY.history.slice(0, 12);
  luckySave();
  const box = $("#luckyResult");
  if (box) box.innerHTML = '<div class="lr-win">🎉 <b>' + esc(label) + "</b></div>";
  luckyPaintHist();
}

function luckyPaintHist() {
  const box = $("#luckyHist");
  if (!box) return;
  box.innerHTML = LUCKY.history.length
    ? '<span class="hint">最近：</span>' + LUCKY.history.slice(0, 6).map((h) =>
        '<span class="lh-chip">' + esc(h.label) + "</span>").join("")
    : "";
}
