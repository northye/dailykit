/* ================== 日历 / 分级表 视图 ================== */

/* ------------------------------------------------ 日历 */
const CAL = { y: 0, m: 0, cells: [], notes: {}, ytitle: "", sel: "", today: "", day: {}, info: null, timer: null,
  recur: {}, recurItems: [] };
const RECUR_MONTH_CN = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"];
const WEEK_HEAD = ["日", "一", "二", "三", "四", "五", "六"];

async function renderCalendar(box) {
  const t = new Date();
  if (!CAL.y) { CAL.y = t.getFullYear(); CAL.m = t.getMonth() + 1; }
  box.innerHTML =
    '<div class="cal-layout">' +
      '<div class="card">' +
        '<div class="cal-head">' +
          '<button class="btn icon" id="calPrev" title="上个月">‹</button>' +
          '<button class="btn icon" id="calNext" title="下个月">›</button>' +
          '<div><div class="cal-title" id="calTitle">—</div><div class="cal-sub" id="calSub"></div></div>' +
          '<div class="spacer"></div>' +
          '<button class="btn sm" id="calRecur">🎂 固定日期</button>' +
          '<button class="btn sm" id="calToday">回到今天</button>' +
        '</div>' +
        '<div class="cal-week">' + WEEK_HEAD.map((w, i) => '<div class="' + (i === 0 || i === 6 ? "we" : "") + '">' + w + '</div>').join("") + '</div>' +
        '<div class="cal-grid" id="calGrid"></div>' +
        '<div class="hint" style="margin-top:12px">点击任意一天写备注或日记；格子里的小字是农历 / 节气 / 节日，右下角的小点表示那天有记录。</div>' +
      '</div>' +
      '<aside class="cal-side">' +
        '<div class="card" id="calDetail"><div class="hint">加载中…</div></div>' +
        '<div class="card"><h4 class="card-title">本月有记录的日子<span class="sub" id="calNoteCount"></span></h4><div id="calMonthNotes"></div></div>' +
      '</aside>' +
    '</div>';

  $("#calPrev").onclick = () => shiftMonth(-1);
  const recurBtn = $("#calRecur");
  if (recurBtn) recurBtn.onclick = () => openRecurModal();
  $("#calNext").onclick = () => shiftMonth(1);
  $("#calToday").onclick = () => { const d = new Date(); loadMonth(d.getFullYear(), d.getMonth() + 1, true); };
  await loadMonth(CAL.y, CAL.m, !CAL.sel);
}

function shiftMonth(delta) {
  let y = CAL.y, m = CAL.m + delta;
  if (m > 12) { m = 1; y++; }
  if (m < 1) { m = 12; y--; }
  loadMonth(y, m, false);
}

async function loadMonth(y, m, selectToday) {
  try {
    const r = await api("/api/calendar?year=" + y + "&month=" + m);
    CAL.y = r.year; CAL.m = r.month; CAL.cells = r.cells || [];
    CAL.notes = r.notes || {}; CAL.ytitle = r.yearTitle || ""; CAL.today = r.today;
  } catch (e) {
    toast("读取日历失败：" + e.message, "err");
    const box = $("#calGrid");
    if (box) box.innerHTML = '<div class="empty" style="grid-column:1/-1;padding:40px 10px">日历数据没读出来<br><span class="hint">' + esc(e.message) + '</span></div>';
    return;
  }
  try {
    const rr = await api("/api/calendar/recur?year=" + CAL.y);
    CAL.recurItems = rr.items || [];
    CAL.recur = {};
    CAL.recurItems.forEach((it) => {
      (CAL.recur[it.date] = CAL.recur[it.date] || []).push(it);
    });
  } catch (e) { CAL.recurItems = []; CAL.recur = {}; }
  $("#calTitle").textContent = CAL.y + " 年 " + CAL.m + " 月";
  $("#calSub").textContent = CAL.ytitle + " · 农历" + (CAL.cells[15] ? CAL.cells[15].lunar.monthName || "" : "");
  let target = CAL.sel;
  const inMonth = CAL.cells.some((c) => c.date === target && c.inMonth);
  if (selectToday || !target || !inMonth) target = (CAL.cells.find((c) => c.date === CAL.today) || {}).date || CAL.cells[0].date;
  paintGrid();
  paintMonthNotes();
  selectDate(target);
}

function paintGrid() {
  const g = $("#calGrid");
  if (!g) return;
  g.innerHTML = CAL.cells.map((c) => {
    const cls = ["cal-cell"];
    if (!c.inMonth) cls.push("dim");
    if (c.week === 6 || c.week === 7) cls.push("weekend");
    if (c.date === CAL.today) cls.push("today");
    if (c.date === CAL.sel) cls.push("sel");
    const n = CAL.notes[c.date];
    if (n) cls.push("imp");
    if (c.festivals && c.festivals.length) cls.push("fest");
    const rec = CAL.recur[c.date];
    if (rec && rec.length) cls.push("recur");
    return '<div class="' + cls.join(" ") + '" data-date="' + c.date + '" title="' + esc(c.lunarText || "") + '">' +
      '<div class="d">' + c.day + '</div>' +
      '<div class="l">' + esc(c.label || "") + '</div>' +
      (rec && rec.length ? '<span class="rcake" title="' + esc(rec[0].title) + '">🎂</span>' : "") +
      (n ? '<span class="dot' + (n.remind ? " imp" : "") + '"></span>' : "") +
      '</div>';
  }).join("");
  $$("#calGrid .cal-cell").forEach((el) => {
    el.onclick = () => selectDate(el.dataset.date);
  });
}

function paintMonthNotes() {
  const box = $("#calMonthNotes");
  const keys = Object.keys(CAL.notes).sort();
  $("#calNoteCount").textContent = keys.length ? keys.length + " 天" : "";
  if (!keys.length) {
    box.innerHTML = '<div class="hint" style="padding:8px 4px">这个月还没有记录。</div>';
    return;
  }
  box.innerHTML = keys.map((k) => {
    const d = parseInt(k.slice(8), 10);
    const n = CAL.notes[k];
    return '<div class="note-item" data-date="' + k + '"><span class="dd">' + d + '日</span>' +
      '<span class="tt">' + esc(n.note || (n.mood != null ? "心情 " + n.mood + " 分" : "（只有日记）")) + '</span></div>';
  }).join("");
  $$("#calMonthNotes .note-item").forEach((el) => el.onclick = () => selectDate(el.dataset.date));
}

async function selectDate(date) {
  if (!date) return;
  CAL.sel = date;
  $$("#calGrid .cal-cell").forEach((el) => el.classList.toggle("sel", el.dataset.date === date));
  const cell = CAL.cells.find((c) => c.date === date);
  CAL.info = cell || null;
  try {
    const r = await api("/api/calendar/day?date=" + enc(date));
    CAL.day = r.day || {};
  } catch (e) { CAL.day = {}; }
  paintDetail();
}

function paintDetail() {
  const box = $("#calDetail");
  const c = CAL.info;
  if (!box || !c) return;
  const lunarText = c.lunar && c.lunar.ok ? c.lunar.text : "";
  const chips = [];
  if (c.jieqi) chips.push('<span class="chip accent">' + esc(c.jieqi) + '</span>');
  (c.festivals || []).forEach((f) => chips.push('<span class="chip accent">' + esc(f) + '</span>'));
  if (c.lunar && c.lunar.ok) chips.push('<span class="chip">' + esc(c.lunar.ganzhi + c.lunar.zodiac + "年") + '</span>');
  box.innerHTML =
    '<div class="day-head"><div class="day-num">' + c.day + '</div>' +
      '<div class="day-meta"><b>' + c.year + " 年 " + c.month + " 月</b> · " + esc(c.weekName) +
      '<br>农历 ' + esc(lunarText) + '</div></div>' +
    '<div class="row wrap" style="gap:6px;margin-bottom:12px">' + chips.join("") + '</div>' +
    (function () {
      const rec = CAL.recur[c.date] || [];
      const mine = CAL.recurItems.filter((x) => x.type === (c.lunar && c.lunar.ok ? "lunar" : "solar"));
      return '<div class="day-recur">' +
        (rec.length
          ? rec.map((x) => '<span class="recur-chip" style="border-color:' + x.color + '">🎂 ' + esc(x.title) +
              '<i>' + esc(x.type === "lunar" ? "农历每年" : "阳历每年") + "</i></span>").join("")
          : '<span class="hint">这天每年没有固定事件</span>') +
        '<button class="btn sm ghost" id="dayRecurBtn">＋ 每年这天</button></div>';
    })() +
    '<div class="day-mood"><span class="em" id="dayMoodEmoji">' + (CAL.day.mood != null ? MOOD_EMOJI[CAL.day.mood] : "🙂") + '</span>' +
      '<input type="range" id="dayMood" min="0" max="10" step="1" value="' + (CAL.day.mood != null ? CAL.day.mood : 5) + '">' +
      '<b id="dayMoodVal">' + (CAL.day.mood != null ? CAL.day.mood : "—") + '</b></div>' +
    '<div class="field"><label>这天是什么日子</label>' +
      '<input type="text" id="dayNote" maxlength="120" placeholder="例如：妈妈生日 / 交房租 / 体检" value="' + esc(CAL.day.note || "") + '"></div>' +
    '<div class="field"><label>日记 / 计划</label>' +
      '<textarea id="dayDiary" placeholder="今天想做的事、心情、计划…">' + esc(CAL.day.diary || "") + '</textarea></div>' +
    '<div class="row"><span class="hint" id="dayState">自动保存</span><div class="spacer"></div>' +
      '<button class="btn sm' + (CAL.day.remind ? " primary" : "") + '" id="dayRemind">' + (CAL.day.remind ? "★ 已标记重要" : "☆ 标记重要") + '</button></div>';

  const note = $("#dayNote"), diary = $("#dayDiary"), state = $("#dayState");
  const save = async (patch) => {
    CAL.day = Object.assign({}, CAL.day, patch);
    if (CAL.day.note || CAL.day.diary || CAL.day.remind || CAL.day.mood != null) {
      CAL.notes[CAL.sel] = { note: CAL.day.note || "", remind: !!CAL.day.remind, mood: CAL.day.mood };
    } else {
      delete CAL.notes[CAL.sel];
    }
    paintGrid();
    paintMonthNotes();
    state.textContent = "保存中…";
    try {
      const r = await api("/api/calendar/day", { method: "POST", body: Object.assign({ date: CAL.sel }, patch) });
      CAL.day = r.day || CAL.day;
      state.textContent = "已保存 " + new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
      if (typeof miniCalLoad === "function") miniCalLoad();

    } catch (e) { state.textContent = "保存失败"; }
  };
  const debounce = (patch) => {
    clearTimeout(CAL.timer);
    state.textContent = "输入中…";
    CAL.timer = setTimeout(() => save(patch), 650);
  };
  const dm = $("#dayMood");
  if (dm) dm.oninput = () => {
    const v = parseInt(dm.value, 10);
    $("#dayMoodVal").textContent = v;
    $("#dayMoodEmoji").textContent = MOOD_EMOJI[v];
    debounce({ mood: v });
  };
  const rb = $("#dayRecurBtn");
  if (rb) rb.onclick = () => {
    const c2 = CAL.info;
    const lunar = c2 && c2.lunar && c2.lunar.ok ? c2.lunar : null;
    openRecurModal({
      date: CAL.sel,
      title: (CAL.day.note || "").trim(),
      type: lunar ? "lunar" : "solar",
      month: lunar ? lunar.lmonth : c2.month,
      day: lunar ? lunar.lday : c2.day,
      leap: !!(lunar && lunar.leap),
    });
  };
  note.oninput = () => debounce({ note: note.value });
  diary.oninput = () => debounce({ diary: diary.value });
  $("#dayRemind").onclick = () => {
    const next = !CAL.day.remind;
    save({ remind: next });
    paintDetail();
  };
}


/* ------------------------------------------------ 每年固定日期 */
function openRecurModal(preset) {
  let editing = null;
  let type = (preset && preset.type) || "solar";
  let month = (preset && preset.month) || 1;
  let day = (preset && preset.day) || 1;
  let leap = !!(preset && preset.leap);
  let title = (preset && preset.title) || "";

  const m = modal('<div id="recurBox"></div>', {
    title: "每年固定日期",
    footer: '<div class="spacer"></div><button class="btn primary" id="recurClose">关闭</button>',
  });
  const box = m.root.querySelector("#recurBox");
  m.root.querySelector("#recurClose").onclick = m.close;

  const dayOptions = () => {
    let h = "";
    for (let i = 1; i <= 30; i++) {
      const label = type === "lunar" ? lunarDayName(i) : i + " 日";
      h += '<option value="' + i + '"' + (i === day ? " selected" : "") + ">" + label + "</option>";
    }
    return h;
  };
  const monthOptions = () => {
    let h = "";
    for (let i = 1; i <= 12; i++) {
      const label = type === "lunar" ? RECUR_MONTH_CN[i - 1] : i + " 月";
      h += '<option value="' + i + '"' + (i === month ? " selected" : "") + ">" + label + "</option>";
    }
    return h;
  };

  function paint() {
    box.innerHTML =
      '<div class="recur-form">' +
        '<div class="field"><label>是什么日子</label>' +
          '<input type="text" id="rcTitle" maxlength="20" placeholder="例如：妈妈生日" value="' + esc(title) + '"></div>' +
        '<div class="row wrap" style="gap:10px;align-items:center">' +
          '<div class="seg" id="rcType">' +
            '<button data-t="solar" class="' + (type === "solar" ? "on" : "") + '">阳历</button>' +
            '<button data-t="lunar" class="' + (type === "lunar" ? "on" : "") + '">农历</button>' +
          "</div>" +
          '<select id="rcMonth">' + monthOptions() + "</select>" +
          '<select id="rcDay">' + dayOptions() + "</select>" +
          (type === "lunar" ? '<label class="rc-leap"><input type="checkbox" id="rcLeap"' + (leap ? " checked" : "") + "> 闰月</label>" : "") +
        "</div>" +
        '<div class="row" style="margin-top:10px;gap:8px">' +
          '<button class="btn primary" id="rcSave">' + (editing ? "保存修改" : "添加") + "</button>" +
          (editing ? '<button class="btn" id="rcCancel">取消编辑</button>' : "") +
        "</div>" +
        '<div class="hint" style="margin-top:8px">勾选农历的话，每年会按农历换算成当年的公历那天（闰月会自动处理）。</div>' +
      "</div>" +
      '<div class="recur-list"><div class="hint" style="margin:10px 0 6px">今年已标记的固定日期（' + CAL.y + ' 年）</div>' +
      (CAL.recurItems.length
        ? CAL.recurItems.map((it) =>
            '<div class="recur-item" data-id="' + it.id + '">' +
              '<span class="ri-dot" style="background:' + it.color + '"></span>' +
              '<span class="ri-title">' + esc(it.title) + "</span>" +
              '<span class="ri-type">' + (it.type === "lunar" ? "农历" : "阳历") + "</span>" +
              '<span class="ri-date">' + esc(it.label) + " → " + esc(it.date.slice(5)) + "</span>" +
              '<button class="ri-del" data-del="' + it.id + '">×</button>' +
            "</div>").join("")
        : '<div class="hint">还没有。上面填一个再点「添加」就行。</div>') +
      "</div>";

    const t = box.querySelector("#rcTitle");
    t.oninput = () => { title = t.value; };
    box.querySelectorAll("#rcType button").forEach((b) => b.onclick = () => {
      type = b.dataset.t;
      if (type === "solar" && month === 12 && day > 31) day = 28;
      paint();
      box.querySelector("#rcTitle").focus();
    });
    box.querySelector("#rcMonth").onchange = (e) => { month = parseInt(e.target.value, 10); };
    box.querySelector("#rcDay").onchange = (e) => { day = parseInt(e.target.value, 10); };
    const lk = box.querySelector("#rcLeap");
    if (lk) lk.onchange = () => { leap = lk.checked; };
    box.querySelector("#rcSave").onclick = saveIt;
    const cc = box.querySelector("#rcCancel");
    if (cc) cc.onclick = () => { editing = null; paint(); };
    box.querySelectorAll("[data-del]").forEach((b) => b.onclick = async (e) => {
      e.stopPropagation();
      if (!confirm("删掉这个固定日期？")) return;
      await api("/api/calendar/recur/delete", { method: "POST", body: { id: b.dataset.del } });
      await refreshRecur();
      paint();
    });
    box.querySelectorAll(".recur-item").forEach((el) => el.onclick = () => {
      const it = CAL.recurItems.find((x) => x.id === el.dataset.id);
      if (!it) return;
      editing = it.id;
      title = it.title; type = it.type; month = it.month; day = it.day; leap = !!it.leap;
      paint();
    });
  }

  async function saveIt() {
    const name = (box.querySelector("#rcTitle").value || "").trim();
    if (!name) return toast("先写个名字，比如「妈妈生日」", "err");
    if (month === 2 && day === 30) day = 28;
    try {
      await api("/api/calendar/recur", { method: "POST", body: {
        id: editing || undefined, title: name, type: type, month: month, day: day, leap: leap,
      } });
      editing = null;
      title = "";
      await refreshRecur();
      await loadMonth(CAL.y, CAL.m, false);
      toast("已保存，以后每年都会标出来", "ok");
      paint();
    } catch (e) { toast("保存失败：" + e.message, "err"); }
  }

  paint();
  setTimeout(() => { const el = box.querySelector("#rcTitle"); if (el) el.focus(); }, 60);
}

function lunarDayName(n) {
  const cn = "一二三四五六七八九十";
  if (n === 10) return "初十";
  if (n < 10) return "初" + cn[n - 1];
  if (n === 20) return "二十";
  if (n < 20) return "十" + cn[n - 11];
  if (n === 30) return "三十";
  return "廿" + cn[n - 21];
}

async function refreshRecur() {
  try {
    const rr = await api("/api/calendar/recur?year=" + CAL.y);
    CAL.recurItems = rr.items || [];
    CAL.recur = {};
    CAL.recurItems.forEach((it) => { (CAL.recur[it.date] = CAL.recur[it.date] || []).push(it); });
    paintGrid();
  } catch (e) {}
}

/* ------------------------------------------------ 分级表 */
/* ------------------------------------------------ 分级表 */
const TIERS = {
  data: null,
  drag: null,
  showNames: localStorage.getItem("dailykit.tierNames") !== "0",
};
const TIER_COLORS = ["#ff5d8f", "#ff8a3d", "#ffd166", "#5ee08a", "#4fc3f7", "#a06bff", "#f472b6", "#94a3b8"];
const INBOX_ID = "inbox";
const INBOX_COLOR = "#64748b";

async function renderTiers(box) {
  try {
    TIERS.data = await api("/api/tiers");
  } catch (e) {
    box.innerHTML = '<div class="banner">读取分级表失败：' + esc(e.message) + '</div>';
    return;
  }
  ensureInbox();
  paintTiers(box);
}

function ensureInbox() {
  const tiers = TIERS.data.tiers || (TIERS.data.tiers = []);
  let box = tiers.find((t) => t.id === INBOX_ID);
  if (!box) {
    box = { id: INBOX_ID, name: "待分类", color: INBOX_COLOR, items: [] };
    tiers.push(box);
  }
  box.name = "待分类";
  if (!Array.isArray(box.items)) box.items = [];
  return box;
}

function realTiers() {
  return (TIERS.data.tiers || []).filter((t) => t.id !== INBOX_ID);
}

function paintTiers(box) {
  box = box || $("#view");
  const inbox = ensureInbox();
  const tiers = realTiers();
  const total = tiers.reduce((a, t) => a + (t.items || []).length, 0);
  const pending = (inbox.items || []).length;

  box.innerHTML =
    '<div class="tier-toolbar">' +
      '<button class="btn primary" id="tierAdd">＋ 添加一个分级</button>' +
      '<span class="chip">共 ' + tiers.length + ' 级 · ' + total + ' 张图</span>' +
      '<button class="btn sm" id="tierExport">导出图片</button>' +
      '<button class="btn sm' + (TIERS.showNames ? " primary" : "") + '" id="tierNames">' +
        (TIERS.showNames ? "👁 显示名字" : "🚫 隐藏名字") + '</button>' +
      '<div class="spacer"></div>' +
      '<span class="hint">图片先放进「待分类」，再拖到上面的分级</span>' +
    '</div>' +
    '<div class="tier-board' + (TIERS.showNames ? "" : " no-names") + '">' +
      (tiers.length ? tiers.map(tierRowHTML).join("") : '<div class="hint" style="padding:20px">还没有分级，点左上角「添加一个分级」</div>') +
    '</div>' +
    '<div class="tier-inbox">' +
      '<div class="ti-head">' +
        '<div class="ti-title">待分类<span class="ti-num">' + pending + '</span></div>' +
        '<div class="ti-actions">' +
          '<button class="btn sm primary" id="tiAdd">＋ 导入图片</button>' +
          (pending ? '<button class="btn sm ghost" id="tiClear">清空</button>' : "") +
        '</div>' +
      '</div>' +
      '<div class="tier-drop ti-drop" data-drop="' + INBOX_ID + '">' +
        (pending
          ? (inbox.items || []).map((it) => itemHTML(it, inbox)).join("")
          : '<div class="ti-empty">把图片拖到这里，或点「导入图片」；也可以复制图片后按 Ctrl+V 粘贴</div>') +
      '</div>' +
    '</div>';

  const addBtn = $("#tierAdd");
  if (addBtn) addBtn.onclick = addTier;
  const te = $("#tierExport");
  if (te) te.onclick = () => { if (window.exportTiersPNG) exportTiersPNG(); };
  const tn = $("#tierNames");
  if (tn) tn.onclick = () => {
    TIERS.showNames = !TIERS.showNames;
    localStorage.setItem("dailykit.tierNames", TIERS.showNames ? "1" : "0");
    paintTiers();
  };
  const tiAdd = $("#tiAdd");
  if (tiAdd) tiAdd.onclick = pickImagesForInbox;
  const tiClear = $("#tiClear");
  if (tiClear) tiClear.onclick = () => {
    if (!confirm("清空「待分类」里的 " + (inbox.items || []).length + " 张图片？（只从分级表移除，文件不删）")) return;
    inbox.items = [];
    saveTiers().then(() => paintTiers());
  };
  bindTierEvents(box);
}

function tierRowHTML(t) {
  const items = t.items || [];
  return '<div class="tier-row" data-tier="' + t.id + '">' +
    '<div class="tier-label" data-label="' + t.id + '" style="background:linear-gradient(160deg,' + t.color + ',' + shade(t.color, -18) + ')">' +
      '<span>' + esc(t.name) + '</span><small>' + items.length + ' 个</small>' +
    '</div>' +
    '<div class="tier-drop" data-drop="' + t.id + '">' +
      (items.length ? items.map((it) => itemHTML(it, t)).join("")
                    : '<div class="tier-hint">把「待分类」里的图拖到这里</div>') +
    '</div></div>';
}

function itemHTML(it, t) {
  const src = it.img ? "/api/media?path=" + enc(it.img) : "";
  return '<div class="tier-item" draggable="true" data-item="' + it.id + '" data-tier="' + t.id + '">' +
    (src ? '<img src="' + src + '" alt="" loading="lazy">' : '<div class="noimg">无图</div>') +
    '<div class="cap" title="' + esc(it.title || "") + '">' + esc(it.title || "") + '</div>' +
    '<button class="x" data-del="' + it.id + '" data-tier="' + t.id + '" title="移除">×</button>' +
    '</div>';
}

function shade(hex, amt) {
  try {
    const n = hex.replace("#", "");
    const r = Math.max(0, Math.min(255, parseInt(n.slice(0, 2), 16) + amt));
    const g = Math.max(0, Math.min(255, parseInt(n.slice(2, 4), 16) + amt));
    const b = Math.max(0, Math.min(255, parseInt(n.slice(4, 6), 16) + amt));
    return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
  } catch (e) { return hex; }
}

function bindTierEvents(box) {
  $$(".tier-item", box).forEach((el) => {
    el.addEventListener("dragstart", (e) => {
      TIERS.drag = { item: el.dataset.item, tier: el.dataset.tier };
      el.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", el.dataset.item);
    });
    el.addEventListener("dragend", () => {
      el.classList.remove("dragging");
      TIERS.drag = null;
      $$(".tier-drop", box).forEach((d) => d.classList.remove("over"));
    });
    const cap = el.querySelector(".cap");
    if (cap) cap.ondblclick = (e) => {
      e.stopPropagation();
      renameItem(el.dataset.tier, el.dataset.item);
    };
  });

  $$("[data-del]", box).forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    removeItem(b.dataset.tier, b.dataset.del);
  });

  $$(".tier-label[data-label]", box).forEach((el) => {
    if (el.dataset.label === INBOX_ID) return;
    el.onclick = () => editTier(el.dataset.label);
  });

  $$(".tier-drop", box).forEach((d) => {
    d.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      d.classList.add("over");
    });
    d.addEventListener("dragleave", (e) => { if (!d.contains(e.relatedTarget)) d.classList.remove("over"); });
    d.addEventListener("drop", async (e) => {
      e.preventDefault();
      d.classList.remove("over");
      const tierId = d.dataset.drop;
      if (e.dataTransfer.files && e.dataTransfer.files.length) {
        await uploadFiles(Array.from(e.dataTransfer.files), tierId);
        return;
      }
      if (TIERS.drag) moveItem(TIERS.drag.tier, TIERS.drag.item, tierId);
    });
  });
}

async function pickImagesForInbox() {
  const p = await picker({ mode: "file", filter: "image", start: App.paths.lastImgDir || App.env.home, title: "选择图片（可多选）" });
  if (!p) return;
  App.paths.lastImgDir = p.replace(/[\\/][^\\/]*$/, "");
  api("/api/paths", { method: "POST", body: { lastImgDir: App.paths.lastImgDir } }).catch(() => {});
  await importImage(INBOX_ID, p);
}

async function importImage(tierId, path) {
  try {
    const r = await api("/api/tiers/import", { method: "POST", body: { path } });
    const tier = TIERS.data.tiers.find((t) => t.id === tierId) || ensureInbox();
    const name = path.split(/[\\/]/).pop().replace(/\.[^.]+$/, "");
    tier.items.push({ id: "i" + Date.now().toString(36), title: name, img: r.path });
    await saveTiers();
    paintTiers();
  } catch (e) { toast("添加失败: " + e.message, "err"); }
}

/* 供拖拽 / 粘贴导入调用：把已上传的图片放进待分类 */
async function tierAddFromPath(path, title) {
  const inbox = ensureInbox();
  inbox.items.push({
    id: "i" + Math.random().toString(36).slice(2, 9),
    title: title || String(path).split(/[\\/]/).pop().replace(/\.[^.]+$/, ""),
    img: path,
  });
  await saveTiers();
  if (typeof paintTiers === "function" && $("#view") && App.view === "data") paintTiers();
}

async function uploadFiles(files, tierId) {
  tierId = tierId || INBOX_ID;
  const imgs = files.filter((f) => /^image\//.test(f.type || "") || /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(f.name || ""));
  if (!imgs.length) return toast("只支持图片文件", "err");
  toast("正在导入 " + imgs.length + " 张图片…");
  const tier = TIERS.data.tiers.find((t) => t.id === tierId) || ensureInbox();
  for (const f of imgs) {
    try {
      const r = await fetch("/api/upload?kind=tier&name=" + enc(f.name), {
        method: "POST",
        headers: { "X-Filename": enc(f.name), "Content-Type": "application/octet-stream" },
        body: f,
      });
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      tier.items.push({ id: "i" + Math.random().toString(36).slice(2, 9), title: f.name.replace(/\.[^.]+$/, ""), img: j.path });
    } catch (e) { toast("「" + f.name + "」导入失败: " + e.message, "err"); }
  }
  await saveTiers();
  paintTiers();
}

function moveItem(fromTier, itemId, toTier) {
  if (fromTier === toTier) return;
  const src = TIERS.data.tiers.find((t) => t.id === fromTier);
  const dst = TIERS.data.tiers.find((t) => t.id === toTier);
  if (!src || !dst) return;
  const idx = (src.items || []).findIndex((i) => i.id === itemId);
  if (idx < 0) return;
  const [it] = src.items.splice(idx, 1);
  (dst.items || (dst.items = [])).push(it);
  saveTiers().then(() => paintTiers());
}

function removeItem(tierId, itemId) {
  const t = TIERS.data.tiers.find((x) => x.id === tierId);
  if (!t) return;
  t.items = (t.items || []).filter((i) => i.id !== itemId);
  saveTiers().then(() => paintTiers());
}

function renameItem(tierId, itemId) {
  const t = TIERS.data.tiers.find((x) => x.id === tierId);
  const it = t && (t.items || []).find((i) => i.id === itemId);
  if (!it) return;
  const v = prompt("给这张图起个名字（留空就不显示名字）", it.title || "");
  if (v === null) return;
  it.title = v.trim();
  saveTiers().then(() => paintTiers());
}

function addTier() {
  const name = prompt("新分级的名字（比如 SSS、神、还行）", "");
  if (name === null) return;
  const color = TIER_COLORS[realTiers().length % TIER_COLORS.length];
  TIERS.data.tiers.push({ id: "t" + Date.now().toString(36), name: (name.trim() || "新分级").slice(0, 16), color, items: [] });
  saveTiers().then(() => paintTiers());
}

function editTier(tierId) {
  const t = TIERS.data.tiers.find((x) => x.id === tierId);
  if (!t || t.id === INBOX_ID) return;
  const m = modal(
    '<div class="field"><label>名称</label><input type="text" id="tName" value="' + esc(t.name) + '" maxlength="16"></div>' +
    '<div class="field"><label>颜色</label><div class="swatches" id="tColors">' +
      TIER_COLORS.map((c) => '<div class="swatch' + (c === t.color ? " on" : "") + '" data-c="' + c + '" style="background:' + c + '"></div>').join("") +
      '<input type="color" id="tColor" value="' + esc(t.color) + '">' +
    '</div></div>' +
    '<div class="hint">改名或换色只影响显示。删除这一级时，里面的图片会移到第一级。</div>',
    { title: "编辑分级「" + t.name + "」", footer: '<button class="btn danger" id="tDel">删除这一级</button><div class="spacer"></div><button class="btn" data-x2>取消</button><button class="btn primary" id="tOk">保存</button>' }
  );
  let color = t.color;
  m.root.querySelector("[data-x2]").onclick = m.close;
  $$("#tColors .swatch", m.root).forEach((s) => s.onclick = () => {
    color = s.dataset.c;
    $$("#tColors .swatch", m.root).forEach((x) => x.classList.toggle("on", x === s));
  });
  $("#tColor", m.root).oninput = (e) => { color = e.target.value; };
  $("#tOk", m.root).onclick = async () => {
    t.name = ($("#tName", m.root).value.trim() || t.name).slice(0, 16);
    t.color = color;
    m.close();
    await saveTiers();
    paintTiers();
  };
  $("#tDel", m.root).onclick = async () => {
    if (!confirm("删除分级「" + t.name + "」？里面的图片会移到第一级。")) return;
    const keep = TIERS.data.tiers.filter((x) => x !== t);
    if (keep.filter((x) => x.id !== INBOX_ID).length < 1) return toast("至少要保留一个分级", "err");
    const first = keep.find((x) => x.id !== INBOX_ID);
    first.items = (first.items || []).concat(t.items || []);
    TIERS.data.tiers = keep;
    m.close();
    await saveTiers();
    paintTiers();
  };
}

async function saveTiers() {
  try {
    TIERS.data = await api("/api/tiers", { method: "POST", body: { tiers: TIERS.data.tiers } });
    ensureInbox();
  } catch (e) { toast("保存失败: " + e.message, "err"); }
}