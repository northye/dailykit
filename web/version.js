/* ================== 版本 / 版本日志 ================== */
const APP_VERSION = "1.0.0";
const APP_BUILD = "2026-11-21";

const CHANGELOG = [
  {
    v: "1.0.0",
    date: "2026-11-21",
    title: "首个正式版",
    groups: [
      { name: "新增", items: [
        "视频工坊：整体音量、剪成两段、指定帧插入、时间轴（字幕 / 配乐 / 多段拼接 / 导出成片）",
        "日历：农历阳历双历、备注、日记、心情滑条，侧边栏小月历一点就进",
        "便签：富文本（加粗 / 斜体 / 下划线 / 颜色 / 字号）、插入图片、画笔圈画、导出 PNG、多张便签 + 分组",
        "计算器：真分数排版、三角 / 导数 / 根号 / 绝对值 / 阶乘、解方程、联立方程（大括号）、不等式求解",
        "函数图像：多个函数同时画、各自配色、缩放平移、导出图片",
        "流程（规则引擎）：输入 / 计算 / 映射表 / 判断 / 随机 / 输出 / 注释，连线自动判断，可存可撤回",
        "分级表：方形卡片、待分类暂存区、拖拽归类、横版图片导出、名字可隐藏",
        "统计图：簇状柱形图、多折线、柱线组合、饼图、多系列雷达图，颜色可改、能导出",
        "小工具：鼠标连点器（F8 全局停止）、随机抽奖（转盘 / 直接生成，可设权重）、快捷键表",
        "个性化：7 套主题、自定义字体与字重、鼠标指针、点击特效、桌宠动画、背景视频、头像（支持动图）",
        "文件导入：拖进来 / Ctrl+V 粘贴 / 选择文件，三种都行",
        "安装包：检测旧版本、一键更新、保留全部数据",
      ] },
      { name: "改进", items: [
        "全局字体粗细现在真的会生效",
        "便签 / 流程 / 图表 / 工程统一了多选、批量删除和分组",
        "任务队列补了说明，不再是空白一片",
        "版本号统一为 1.0.0，并加入版本日志与数据备份",
      ] },
      { name: "修复", items: [
        "流程图切换页面后连线位置错乱",
        "心情条悬停时容易点不到",
        "分级表导出是竖版的问题",
      ] },
    ],
  },
];

function verCompare(a, b) {
  const pa = String(a).split(".").map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function openChangelog(highlight) {
  const H = [];
  H.push('<div class="cl-wrap">');
  H.push('<div class="cl-head"><b>日常工坊 DailyKit</b><span>当前版本 v' + esc(APP_VERSION) + " · " + esc(APP_BUILD) + "</span></div>");
  CHANGELOG.forEach((e, i) => {
    const cur = i === 0;
    H.push('<div class="cl-ver' + (cur ? " cur" : "") + '">' +
      '<div class="cl-v"><span class="cl-num">v' + esc(e.v) + "</span>" +
      (cur ? '<span class="cl-badge">当前版本</span>' : "") +
      '<span class="cl-date">' + esc(e.date) + "</span></div>" +
      (e.title ? '<div class="cl-title">' + esc(e.title) + "</div>" : "") +
      (e.groups || []).map((g) =>
        '<div class="cl-group"><div class="cl-gname">' + esc(g.name) + "</div><ul>" +
        g.items.map((it) => "<li>" + esc(it) + "</li>").join("") +
        "</ul></div>").join("") +
      "</div>");
  });
  H.push('<div class="hint" style="margin-top:10px">新版本会覆盖程序文件，但 data 文件夹里的东西（日历、便签、分级表、工程）都会保留；也可以用「数据备份」导出成一个文件。</div>');
  H.push("</div>");
  const m = modal(H.join(""), {
    title: "版本日志",
    wide: true,
    footer: '<div class="spacer"></div><button class="btn primary" id="clOk">知道了</button>',
  });
  const b = m.root.querySelector("#clOk");
  if (b) b.onclick = m.close;
  const target = m.root.querySelector(".cl-ver.cur");
  if (target && highlight) target.scrollIntoView({ block: "start" });
}

function versionBoot() {
  const v = App.version || APP_VERSION;
  const tag = document.getElementById("verTag");
  if (tag) {
    tag.textContent = "v" + v + " · 本机运行";
    tag.onclick = () => openChangelog(true);
    tag.style.cursor = "pointer";
  }
  let last = "";
  try { last = localStorage.getItem("dailykit.lastVersion") || ""; } catch (e) {}
  if (last && last !== v && verCompare(v, last) > 0) {
    setTimeout(() => {
      toast("已更新到 v" + v, "ok");
      setTimeout(() => openChangelog(true), 600);
    }, 900);
  }
  try { localStorage.setItem("dailykit.lastVersion", v); } catch (e) {}
}
