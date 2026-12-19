/* ================== 积木编程（Google Blockly） ================== */

const BLK = {
  lib: null, ws: null, theme: null, toolbox: null, defs: false,
  pid: "", name: "", xml: "", logs: [], running: false, worker: null,
  style: false, resized: false, saveTimer: null, ack: false, pmeta: null, pmetaLoaded: false,
  watch: false, watchTimer: null, watchMap: {}, lastFire: {}, watchFails: 0, polling: false,
};

const BLK_KEY = "dailykit.blocks.autosave";
const BLK_PMETA_KEY = "dailykit.blocks.plugin";

function blkPluginMeta() {
  const raw = BLK.pmeta || {};
  const page = raw.page || {};
  const clean = (arr) => (Array.isArray(arr) ? arr : []).map((x) => ({
    key: String((x && x.key) || ""),
    label: String((x && x.label) || ""),
    placeholder: String((x && x.placeholder) || ""),
    primary: !!(x && x.primary),
  }));
  return {
    id: String(raw.id || ""),
    name: String(raw.name || BLK.name || "我的积木插件"),
    icon: String(raw.icon || "🧩"),
    version: String(raw.version || "1.0.0"),
    description: String(raw.description || ""),
    page: {
      title: String(page.title || raw.name || BLK.name || "我的积木插件"),
      subtitle: String(page.subtitle || ""),
      inputs: clean(page.inputs),
      buttons: clean(page.buttons),
    },
  };
}

function blkButtonOptions() {
  const bs = blkPluginMeta().page.buttons.filter((b) => b.key);
  return bs.length ? bs.map((b) => [b.label || b.key, b.key])
    : [["（先在「🧩 插件」里添加按钮）", ""]];
}

function blkInputOptions() {
  const xs = blkPluginMeta().page.inputs.filter((x) => x.key);
  return xs.length ? xs.map((x) => [x.label || x.key, x.key])
    : [["（先在「🧩 插件」里添加输入框）", ""]];
}


/* ---------- 样式 ---------- */
function blkStyle() {
  if (BLK.style) return;
  BLK.style = true;
  const st = document.createElement("style");
  st.id = "blocks-style";
  st.textContent = `
.blk-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:12px 14px}
.blk-bar .inp{max-width:220px}
.blk-tip{padding:0 14px 12px;color:#8a93a6;font-size:.76rem;line-height:1.6}
.blk-canvas{height:calc(100vh - 330px);min-height:380px;border-radius:14px;overflow:hidden;border:1px solid var(--line,rgba(255,255,255,.08));background:#0b0e14}
.blk-out-card{margin-top:12px}
.blk-out-head{display:flex;align-items:center;gap:10px;font-size:.85rem}
.blk-out-head .hint{font-size:.72rem}
.blk-out{max-height:190px;overflow:auto;font-family:var(--mono,monospace);font-size:.75rem;line-height:1.65;padding:8px 2px 2px}
.blk-line{white-space:pre-wrap;word-break:break-word}
.blk-line.note{color:#8a93a6}
.blk-line.err{color:#ff9aa8}
.blk-warn ul{margin:8px 0 10px;padding-left:20px;color:#c9d2e3;font-size:.8rem;line-height:1.8}
.blk-warn .hint{line-height:1.7}
.blk-loading{padding:40px 0;text-align:center;color:#8a93a6}
.blk-code{margin:0;padding:12px 14px;max-height:60vh;overflow:auto;background:rgba(0,0,0,.3);border-radius:12px;font-family:var(--mono,monospace);font-size:.75rem;line-height:1.7;color:#c9d2e3}
.blk-pm-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.blk-pm-grid label{display:flex;flex-direction:column;gap:4px;font-size:.76rem;color:#98a2b6}
.blk-pm-grid .inp{width:100%}
.blk-pm-sec{margin-top:16px;padding-top:14px;border-top:1px solid rgba(255,255,255,.08)}
.blk-pm-sec h4{margin:0 0 8px;font-size:.86rem;display:flex;align-items:center;gap:8px}
.blk-pm-row{display:flex;gap:6px;align-items:center;margin-top:6px}
.blk-pm-row .inp{flex:1;min-width:0}
.blk-pm-row .inp.key{flex:0 0 110px;font-family:var(--mono,monospace);font-size:.72rem;color:#8a93a6}
.blk-pm-hint{color:#8a93a6;font-size:.74rem;line-height:1.65;margin-top:8px}
.blk-pm-load{display:flex;gap:8px;align-items:center;margin-bottom:4px}
.blk-pm-load select{flex:1;padding:8px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:#141923;color:#dfe6f5;font:inherit;font-size:.8rem}
`;
  document.head.appendChild(st);
}

/* ---------- 按需加载 Blockly ---------- */
function blkLoadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => res();
    s.onerror = () => rej(new Error("加载失败：" + src));
    document.head.appendChild(s);
  });
}

function blkLib() {
  if (BLK.lib) return BLK.lib;
  BLK.lib = blkLoadScript("/web/vendor/blockly/blockly.min.js")
    .then(() => blkLoadScript("/web/vendor/blockly/msg/zh-hans.js"))
    .then(() => (typeof blkLoadCatalog === "function" ? blkLoadCatalog() : null))
    .then(() => { blkDefs(); return true; })
    .catch((e) => { BLK.lib = null; throw e; });
  return BLK.lib;
}

/* ---------- 自定义积木 / 生成器 / 主题 ---------- */
function blkDefs() {
  if (BLK.defs || !window.Blockly) return;
  BLK.defs = true;
  const B = window.Blockly;
  const J = B.JavaScript;

  B.defineBlocksWithJsonArray([
    {
      type: "dk_print",
      message0: "输出 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#7C8CFF",
      tooltip: "在下方输出区打印一行",
    },
    {
      type: "dk_toast",
      message0: "弹提示 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#2EE6B0",
      tooltip: "在界面右上角弹出提示",
    },
    {
      type: "dk_now",
      message0: "当前时间",
      output: "String",
      colour: "#00C2FF",
      tooltip: "返回类似 18:30:05 的时间字符串",
    },
    {
      type: "dk_open",
      message0: "打开 %1",
      args0: [{ type: "input_value", name: "TARGET" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "用默认程序打开文件 / 文件夹，或打开一个网址",
    },
    {
      type: "dk_mouse_move",
      message0: "鼠标移动到 x %1 y %2",
      args0: [
        { type: "input_value", name: "X" },
        { type: "input_value", name: "Y" },
      ],
      inputsInline: true,
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "坐标从屏幕左上角算起",
    },
    {
      type: "dk_mouse_click",
      message0: "鼠标 %1",
      args0: [{ type: "field_dropdown", name: "MODE", options: [
        ["左键单击", "left"], ["右键单击", "right"], ["左键双击", "double"],
      ] }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "在鼠标当前位置点击",
    },
    {
      type: "dk_mouse_scroll",
      message0: "鼠标滚轮 %1 格（正数向上）",
      args0: [{ type: "input_value", name: "AMOUNT" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
    },
    {
      type: "dk_key",
      message0: "按键 %1",
      args0: [{ type: "field_input", name: "COMBO", text: "enter" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "组合键写法：ctrl+c、alt+tab、f8、enter、left",
    },
    {
      type: "dk_type",
      message0: "输入文字 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "把文字打到你当前选中的窗口里，支持中文",
    },
    {
      type: "dk_wait",
      message0: "等待 %1 秒",
      args0: [{ type: "input_value", name: "SEC" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "可以写小数，例如 0.5",
    },
    {
      type: "dk_volume",
      message0: "音量 %1",
      args0: [{ type: "field_dropdown", name: "ACTION", options: [
        ["调大", "up"], ["调小", "down"], ["静音", "mute"],
      ] }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
    },
    {
      type: "dk_clip_set",
      message0: "复制到剪贴板 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
    },
    {
      type: "dk_clip_get",
      message0: "读取剪贴板",
      output: "String",
      colour: "#FF5D8F",
      tooltip: "拿到剪贴板里的文字",
    },
    {
      type: "dk_screen",
      message0: "屏幕 %1",
      args0: [{ type: "field_dropdown", name: "DIM", options: [
        ["宽度", "W"], ["高度", "H"],
      ] }],
      output: "Number",
      colour: "#FF5D8F",
    },
    {
      type: "dk_cursor",
      message0: "鼠标位置",
      output: "String",
      colour: "#FF5D8F",
      tooltip: "返回类似 640, 360 的文字",
    },
    {
      type: "dk_launch",
      message0: "启动程序 %1",
      args0: [{ type: "input_value", name: "TARGET" }],
      message1: "参数 %1",
      args1: [{ type: "input_value", name: "ARGS" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "像运行对话框一样启动程序，程序名可直接写 notepad",
    },
    {
      type: "dk_mouse_drag",
      message0: "鼠标拖拽到 x %1 y %2",
      args0: [
        { type: "input_value", name: "X" },
        { type: "input_value", name: "Y" },
      ],
      inputsInline: true,
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "在当前鼠标位置按下左键，拖到目标坐标再松开",
    },
    {
      type: "dk_win_active",
      message0: "当前窗口标题",
      output: "String",
      colour: "#FF5D8F",
    },
    {
      type: "dk_win_list",
      message0: "窗口列表",
      output: "String",
      colour: "#FF5D8F",
      tooltip: "每行一个当前可见窗口的标题",
    },
    {
      type: "dk_win_do",
      message0: "窗口标题包含 %1 就 %2",
      args0: [
        { type: "field_input", name: "MATCH", text: "记事本" },
        { type: "field_dropdown", name: "ACTION", options: [
          ["激活", "activate"], ["最小化", "min"], ["最大化", "max"], ["关闭", "close"],
        ] },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "匹配第一个标题包含这段文字的窗口；留空表示当前窗口",
    },
    {
      type: "dk_screenshot",
      message0: "截图存成 %1",
      args0: [{ type: "input_value", name: "PATH" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "截整个屏幕（含多显示器），存为 PNG，文件夹必须已存在",
    },
    {
      type: "dk_pixel",
      message0: "屏幕颜色 x %1 y %2",
      args0: [
        { type: "input_value", name: "X" },
        { type: "input_value", name: "Y" },
      ],
      inputsInline: true,
      output: "String",
      colour: "#FF5D8F",
      tooltip: "返回 #RRGGBB",
    },
    {
      type: "dk_sysinfo",
      message0: "系统 %1",
      args0: [{ type: "field_dropdown", name: "WHAT", options: [
        ["用户名", "user"], ["计算机名", "host"], ["系统版本", "os"],
        ["CPU 核数", "cpu"], ["内存", "mem"], ["磁盘剩余", "disk"],
        ["开机时长", "uptime"], ["本机 IP", "ip"],
      ] }],
      output: "String",
      colour: "#FF5D8F",
    },
    {
      type: "dk_battery",
      message0: "电池电量",
      output: "String",
      colour: "#FF5D8F",
    },
    {
      type: "dk_special_dir",
      message0: "文件夹 %1",
      args0: [{ type: "field_dropdown", name: "NAME", options: [
        ["桌面", "desktop"], ["文档", "documents"], ["下载", "downloads"],
        ["图片", "pictures"], ["音乐", "music"], ["视频", "videos"],
        ["程序数据", "appdata"], ["临时目录", "temp"],
      ] }],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "返回这个系统文件夹的完整路径",
    },
    {
      type: "dk_beep",
      message0: "响一声 %1 赫兹 %2 毫秒",
      args0: [
        { type: "input_value", name: "FREQ" },
        { type: "input_value", name: "MS" },
      ],
      inputsInline: true,
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "用系统扬声器响一声，最长 2000 毫秒",
    },
    {
      type: "dk_speak",
      message0: "朗读 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "用系统语音念出来，最多 500 字",
    },
    {
      type: "dk_lock",
      message0: "锁定屏幕",
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
    },
    {
      type: "dk_file_read",
      message0: "读取文件 %1",
      args0: [{ type: "input_value", name: "PATH" }],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "按 UTF-8 / GBK 读文本文件，最多 200 KB",
    },
    {
      type: "dk_file_write",
      message0: "写入文件 %1",
      args0: [{ type: "input_value", name: "PATH" }],
      message1: "内容 %1 方式 %2",
      args1: [
        { type: "input_value", name: "TEXT" },
        { type: "field_dropdown", name: "MODE", options: [
          ["覆盖", "w"], ["追加", "a"],
        ] },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "写 UTF-8 文本，最多 1 MB，文件夹必须已存在",
    },
    {
      type: "dk_file_list",
      message0: "列出文件夹 %1",
      args0: [{ type: "input_value", name: "PATH" }],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "每行一个名字，文件夹带反斜杠，最多 300 项",
    },
    {
      type: "dk_file_exists",
      message0: "文件存在 %1",
      args0: [{ type: "input_value", name: "PATH" }],
      output: "Boolean",
      colour: "#FF5D8F",
    },
    {
      type: "dk_folder_create",
      message0: "新建文件夹 %1",
      args0: [{ type: "input_value", name: "PATH" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "可以一次建多层文件夹，已存在也不算错",
    },
    {
      type: "dk_recycle",
      message0: "移到回收站 %1",
      args0: [{ type: "input_value", name: "PATH" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "不是直接删除，还能从回收站恢复；不能删磁盘根目录",
    },
    {
      type: "dk_http_get",
      message0: "读取网址 %1",
      args0: [{ type: "input_value", name: "URL" }],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "GET 一个 http/https 网址，返回正文，最多 200 KB",
    },
    {
      type: "dk_win_geom",
      message0: "窗口 %1 的位置和大小",
      args0: [{ type: "input_value", name: "MATCH" }],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "写标题关键词，留空表示当前窗口；返回标题、进程、坐标和宽高",
    },
    {
      type: "dk_win_move",
      message0: "窗口 %1 移到 x %2 y %3",
      args0: [
        { type: "input_value", name: "MATCH" },
        { type: "input_value", name: "X" },
        { type: "input_value", name: "Y" },
      ],
      message1: "宽 %1 高 %2（0 表示不变）",
      args1: [
        { type: "input_value", name: "W" },
        { type: "input_value", name: "H" },
      ],
      inputsInline: true,
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "只改位置就把宽高留 0",
    },
    {
      type: "dk_win_top",
      message0: "窗口 %1 置顶 %2",
      args0: [
        { type: "input_value", name: "MATCH" },
        { type: "field_dropdown", name: "ON", options: [["开", "on"], ["关", "off"]] },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "置顶要写窗口标题关键词",
    },
    {
      type: "dk_win_click",
      message0: "点击窗口 %1 内 x %2 y %3",
      args0: [
        { type: "input_value", name: "MATCH" },
        { type: "input_value", name: "X" },
        { type: "input_value", name: "Y" },
      ],
      message1: "鼠标键 %1",
      args1: [{ type: "field_dropdown", name: "BUTTON", options: [
        ["左键", "left"], ["右键", "right"], ["双击", "double"],
      ] }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "坐标从窗口左上角算起，会先把窗口带到前面",
    },
    {
      type: "dk_win_wait",
      message0: "等窗口 %1 %2",
      args0: [
        { type: "input_value", name: "MATCH" },
        { type: "field_dropdown", name: "MODE", options: [["出现", "appear"], ["消失", "gone"]] },
      ],
      message1: "最多等 %1 秒",
      args1: [{ type: "input_value", name: "TIMEOUT" }],
      output: "Boolean",
      colour: "#FF5D8F",
      tooltip: "等到返回真，超时返回假",
    },
    {
      type: "dk_win_shot",
      message0: "窗口 %1 截图存到 %2",
      args0: [
        { type: "input_value", name: "MATCH" },
        { type: "input_value", name: "PATH" },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "只截这个窗口，留空截当前窗口；会存成 PNG",
    },
    {
      type: "dk_find_color",
      message0: "在区域 x %1 y %2 宽 %3 高 %4 找颜色 %5",
      args0: [
        { type: "input_value", name: "X" },
        { type: "input_value", name: "Y" },
        { type: "input_value", name: "W" },
        { type: "input_value", name: "H" },
        { type: "input_value", name: "COLOR" },
      ],
      message1: "容差 %1",
      args1: [{ type: "input_value", name: "TOL" }],
      inputsInline: true,
      output: "String",
      colour: "#FF5D8F",
      tooltip: "颜色写 #RRGGBB，返回第一个匹配点的「x, y」，没找到是空的",
    },
    {
      type: "dk_file_copy",
      message0: "复制 %1 到 %2",
      args0: [
        { type: "input_value", name: "SRC" },
        { type: "input_value", name: "DST" },
      ],
      message1: "目标已存在时 %1",
      args1: [{ type: "field_dropdown", name: "OVER", options: [
        ["就报错", "no"], ["直接覆盖", "yes"],
      ] }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "文件和文件夹都能复制；写到文件夹路径表示放进这个文件夹",
    },
    {
      type: "dk_file_move",
      message0: "移动 %1 到 %2",
      args0: [
        { type: "input_value", name: "SRC" },
        { type: "input_value", name: "DST" },
      ],
      message1: "目标已存在时 %1",
      args1: [{ type: "field_dropdown", name: "OVER", options: [
        ["就报错", "no"], ["直接覆盖", "yes"],
      ] }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "跨盘移动会先复制再删除",
    },
    {
      type: "dk_file_find",
      message0: "在 %1 里找名字含 %2 的文件",
      args0: [
        { type: "input_value", name: "PATH" },
        { type: "input_value", name: "PATTERN" },
      ],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "往下找 6 层，最多列 300 个结果",
    },
    {
      type: "dk_file_info",
      message0: "文件信息 %1",
      args0: [{ type: "input_value", name: "PATH" }],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "返回大小和修改时间",
    },
    {
      type: "dk_zip_make",
      message0: "压缩 %1 成 %2",
      args0: [
        { type: "input_value", name: "SRC" },
        { type: "input_value", name: "DST" },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "压缩包已存在会报错",
    },
    {
      type: "dk_zip_extract",
      message0: "解压 %1 到 %2",
      args0: [
        { type: "input_value", name: "SRC" },
        { type: "input_value", name: "DST" },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "只支持 zip；带 ../ 的不安全路径会被拒绝",
    },
    {
      type: "dk_download",
      message0: "下载 %1 存到 %2",
      args0: [
        { type: "input_value", name: "URL" },
        { type: "input_value", name: "PATH" },
      ],
      message1: "文件已存在时 %1",
      args1: [{ type: "field_dropdown", name: "OVER", options: [
        ["就报错", "no"], ["直接覆盖", "yes"],
      ] }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "最多下载 50 MB",
    },
    {
      type: "dk_proc_list",
      message0: "进程列表 筛选 %1",
      args0: [{ type: "input_value", name: "FILTER" }],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "按内存占用排，最多列 120 个；筛选留空就是全部",
    },
    {
      type: "dk_proc_kill",
      message0: "结束进程 %1",
      args0: [{ type: "input_value", name: "NAME" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "写完整进程名，例如 notepad.exe；系统进程不允许结束",
    },
    {
      type: "dk_run_cmd",
      message0: "运行命令 %1",
      args0: [{ type: "input_value", name: "CMD" }],
      message1: "最多等 %1 秒",
      args1: [{ type: "input_value", name: "TIMEOUT" }],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "用 cmd 运行并返回输出，最多 2 万字节；要打印就套在「输出」里",
    },
    {
      type: "dk_perf",
      message0: "CPU 和内存占用",
      output: "String",
      colour: "#FF5D8F",
    },
    {
      type: "dk_display",
      message0: "显示器信息",
      output: "String",
      colour: "#FF5D8F",
      tooltip: "返回屏幕数量、分辨率和缩放比例",
    },
    {
      type: "dk_play_sound",
      message0: "播放声音 %1",
      args0: [{ type: "input_value", name: "PATH" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "只支持 .wav，异步播放",
    },
    {
      type: "dk_msgbox",
      message0: "弹窗 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      message1: "标题 %1 样式 %2",
      args1: [
        { type: "input_value", name: "TITLE" },
        { type: "field_dropdown", name: "KIND", options: [
          ["提示", "info"], ["警告", "warn"], ["错误", "error"], ["问 是/否", "yesno"],
        ] },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "会停在那里等人点掉",
    },
    {
      type: "dk_mouse_down",
      message0: "按下鼠标 %1",
      args0: [{ type: "field_dropdown", name: "BUTTON", options: [
        ["左键", "left"], ["右键", "right"], ["中键", "middle"],
      ] }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "配合「松开鼠标」可以做按住拖动",
    },
    {
      type: "dk_mouse_up",
      message0: "松开鼠标 %1",
      args0: [{ type: "field_dropdown", name: "BUTTON", options: [
        ["左键", "left"], ["右键", "right"], ["中键", "middle"],
      ] }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
    },
    {
      type: "dk_key_down",
      message0: "按下按键 %1",
      args0: [{ type: "field_input", name: "KEY", text: "shift" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "按键名和按键积木一样，例如 shift、ctrl、a",
    },
    {
      type: "dk_key_up",
      message0: "松开按键 %1",
      args0: [{ type: "field_input", name: "KEY", text: "shift" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#FF5D8F",
    },
    {
      type: "dk_http_post",
      message0: "POST 到 %1",
      args0: [{ type: "input_value", name: "URL" }],
      message1: "内容 %1",
      args1: [{ type: "input_value", name: "BODY" }],
      output: "String",
      colour: "#FF5D8F",
      tooltip: "默认按 JSON 发送，返回正文",
    },
    {
      type: "dk_port",
      message0: "主机 %1 端口 %2 通吗",
      args0: [
        { type: "input_value", name: "HOST" },
        { type: "input_value", name: "PORT" },
      ],
      inputsInline: true,
      output: "Boolean",
      colour: "#FF5D8F",
      tooltip: "最多等 2 秒",
    },
    {
      type: "dk_wifi",
      message0: "当前 Wi-Fi 名称",
      output: "String",
      colour: "#FF5D8F",
    },
    {
      type: "dk_json_get",
      message0: "从 %1 取值",
      args0: [{ type: "input_value", name: "TEXT" }],
      args1: [{ type: "field_input", name: "KEY", text: "name" }],
      message1: "字段 %1",
      output: "String",
      colour: "#FF8C1A",
      tooltip: "字段可以写 a.b 取嵌套；取不到是空的",
    },
    {
      type: "dk_regex_find",
      message0: "在 %1 里找正则 %2",
      args0: [
        { type: "input_value", name: "TEXT" },
        { type: "input_value", name: "PATTERN" },
      ],
      output: "String",
      colour: "#FF8C1A",
      tooltip: "返回第一个匹配到的内容，没有是空的",
    },
    {
      type: "dk_regex_test",
      message0: "%1 能匹配正则 %2 吗",
      args0: [
        { type: "input_value", name: "TEXT" },
        { type: "input_value", name: "PATTERN" },
      ],
      output: "Boolean",
      colour: "#FF8C1A",
    },
    {
      type: "dk_regex_replace",
      message0: "把 %1 里正则 %2 换成 %3",
      args0: [
        { type: "input_value", name: "TEXT" },
        { type: "input_value", name: "PATTERN" },
        { type: "input_value", name: "REPL" },
      ],
      output: "String",
      colour: "#FF8C1A",
      tooltip: "换掉所有匹配",
    },
    {
      type: "dk_b64e",
      message0: "Base64 编码 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String",
      colour: "#FF8C1A",
    },
    {
      type: "dk_b64d",
      message0: "Base64 解码 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String",
      colour: "#FF8C1A",
    },
    {
      type: "dk_url_e",
      message0: "网址编码 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String",
      colour: "#FF8C1A",
    },
    {
      type: "dk_url_d",
      message0: "网址解码 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String",
      colour: "#FF8C1A",
    },
    {
      type: "dk_sha256",
      message0: "SHA-256 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String",
      colour: "#FF8C1A",
      tooltip: "返回 64 位十六进制",
    },
    {
      type: "dk_date",
      message0: "日期时间 格式 %1",
      args0: [{ type: "field_input", name: "FMT", text: "YYYY-MM-DD HH:mm:ss" }],
      output: "String",
      colour: "#FF8C1A",
      tooltip: "支持 YYYY MM DD HH mm ss SSS",
    },
    {
      type: "dk_when_hotkey",
      message0: "当按下热键 %1",
      args0: [{ type: "field_input", name: "KEY", text: "ctrl+alt+k" }],
      nextStatement: null,
      colour: "#FF8A3D",
      tooltip: "全局热键，页面不在前台也能触发；字母/数字要加 ctrl、alt 或 shift",
    },
    {
      type: "dk_when_every",
      message0: "每隔 %1 %2 触发",
      args0: [
        { type: "field_number", name: "SEC", value: 5, min: 1, max: 86400, precision: 1 },
        { type: "field_dropdown", name: "UNIT", options: [["秒", "sec"], ["分钟", "min"]] },
      ],
      nextStatement: null,
      colour: "#FF8A3D",
      tooltip: "按固定间隔触发；页面开着才生效",
    },
    {
      type: "dk_when_daily",
      message0: "每天 %1 触发",
      args0: [{ type: "field_input", name: "TIME", text: "08:00" }],
      nextStatement: null,
      colour: "#FF8A3D",
      tooltip: "24 小时制 HH:MM，例如 08:30",
    },
    {
      type: "dk_when_window",
      message0: "当窗口标题含 %1 %2",
      args0: [
        { type: "field_input", name: "MATCH", text: "记事本" },
        { type: "field_dropdown", name: "STATE", options: [["出现", "appear"], ["消失", "gone"]] },
      ],
      nextStatement: null,
      colour: "#FF8A3D",
      tooltip: "按标题关键词判断窗口出现或消失；启用时已经存在的窗口不会补触发",
    },
    {
      type: "dk_when_file",
      message0: "当文件 %1 %2",
      args0: [
        { type: "field_input", name: "PATH", text: "C:\\Users\\Public\\a.txt" },
        { type: "field_dropdown", name: "MODE", options: [["有变化", "change"], ["出现", "appear"]] },
      ],
      nextStatement: null,
      colour: "#FF8A3D",
      tooltip: "监视文件修改时间/大小；「有变化」只对已存在的文件生效，「出现」是从无到有；写完整路径，支持 %USERPROFILE% 等变量",
    },
    {
      type: "dk_event_value",
      message0: "触发时的值",
      output: "String",
      colour: "#FF8A3D",
      tooltip: "热键名 / 触发时间 / 窗口标题 / 文件路径",
    },
    {
      type: "dk_event_type",
      message0: "触发类型",
      output: "String",
      colour: "#FF8A3D",
      tooltip: "hotkey / every / daily / window / file",
    },
    {
      type: "dk_on_button",
      message0: "当按钮 %1 被点击",
      args0: [{ type: "field_dropdown", name: "KEY", options: blkButtonOptions }],
      nextStatement: null,
      colour: "#7C5CFF",
      tooltip: "按钮在「🧩 插件」里添加；点按钮时运行下面这串积木",
    },
    {
      type: "dk_on_start",
      message0: "当插件启动",
      nextStatement: null,
      colour: "#7C5CFF",
      tooltip: "插件页面打开时运行一次",
    },
    {
      type: "dk_input_value",
      message0: "读取输入 %1",
      args0: [{ type: "field_dropdown", name: "KEY", options: blkInputOptions }],
      output: "String",
      colour: "#7C5CFF",
      tooltip: "读取插件页面上输入框里的内容",
    },
    {
      type: "dk_store_get",
      message0: "读取插件数据 %1 默认 %2",
      args0: [
        { type: "field_input", name: "KEY", text: "key" },
        { type: "input_value", name: "DEF" },
      ],
      output: "String",
      colour: "#7C5CFF",
      tooltip: "数据存在插件自己的 data/store.json，关掉页面也还在",
    },
    {
      type: "dk_store_set",
      message0: "保存插件数据 %1 = %2",
      args0: [
        { type: "field_input", name: "KEY", text: "key" },
        { type: "input_value", name: "VALUE" },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#7C5CFF",
      tooltip: "自动保存到这个插件自己的数据文件",
    },
    {
      type: "dk_result",
      message0: "显示结果 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null,
      nextStatement: null,
      colour: "#7C5CFF",
      tooltip: "显示在插件页面的结果区",
    },
  ]);

  J.forBlock["dk_print"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return "__log(" + v + ");\n";
  };
  J.forBlock["dk_toast"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return "__toast(" + v + ");\n";
  };
  J.forBlock["dk_now"] = function () {
    return ["__now()", J.ORDER_NONE];
  };
  J.forBlock["dk_open"] = function (b, g) {
    const v = g.valueToCode(b, "TARGET", J.ORDER_NONE) || "''";
    return "__sys('open', {target:" + v + "});\n";
  };
  J.forBlock["dk_mouse_move"] = function (b, g) {
    const x = g.valueToCode(b, "X", J.ORDER_NONE) || "0";
    const y = g.valueToCode(b, "Y", J.ORDER_NONE) || "0";
    return "__sys('mouse_move', {x:" + x + ", y:" + y + "});\n";
  };
  J.forBlock["dk_mouse_click"] = function (b) {
    return "__sys('mouse_click', {mode:'" + b.getFieldValue("MODE") + "'});\n";
  };
  J.forBlock["dk_mouse_scroll"] = function (b, g) {
    const v = g.valueToCode(b, "AMOUNT", J.ORDER_NONE) || "0";
    return "__sys('mouse_scroll', {amount:" + v + "});\n";
  };
  J.forBlock["dk_key"] = function (b) {
    return "__sys('key', {combo:" + JSON.stringify(b.getFieldValue("COMBO") || "enter") + "});\n";
  };
  J.forBlock["dk_type"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return "__sys('type', {text:" + v + "});\n";
  };
  J.forBlock["dk_wait"] = function (b, g) {
    const v = g.valueToCode(b, "SEC", J.ORDER_NONE) || "0";
    return "__sleep((" + v + ") * 1000);\n";
  };
  J.forBlock["dk_volume"] = function (b) {
    return "__sys('volume', {action:'" + b.getFieldValue("ACTION") + "'});\n";
  };
  J.forBlock["dk_clip_set"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return "__sys('clip_set', {text:" + v + "});\n";
  };
  J.forBlock["dk_clip_get"] = function () {
    return ["(__sys('clip_get', {}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_screen"] = function (b) {
    const k = b.getFieldValue("DIM") === "H" ? "h" : "w";
    return ["(__sys('screen_size', {})." + k + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_cursor"] = function () {
    return ["(__sys('cursor_pos', {}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_launch"] = function (b, g) {
    const t = g.valueToCode(b, "TARGET", J.ORDER_NONE) || "''";
    const a = g.valueToCode(b, "ARGS", J.ORDER_NONE) || "''";
    return "__sys('launch', {target:" + t + ", args:" + a + "});\n";
  };
  J.forBlock["dk_mouse_drag"] = function (b, g) {
    const x = g.valueToCode(b, "X", J.ORDER_NONE) || "0";
    const y = g.valueToCode(b, "Y", J.ORDER_NONE) || "0";
    return "__sys('mouse_drag', {x:" + x + ", y:" + y + "});\n";
  };
  J.forBlock["dk_win_active"] = function () {
    return ["(__sys('win_active', {}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_win_list"] = function () {
    return ["(__sys('win_list', {}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_win_do"] = function (b) {
    return "__sys('win_do', {match:" + JSON.stringify(b.getFieldValue("MATCH") || "") +
      ", action:'" + b.getFieldValue("ACTION") + "'});\n";
  };
  J.forBlock["dk_screenshot"] = function (b, g) {
    const v = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return "__sys('screenshot', {path:" + v + "});\n";
  };
  J.forBlock["dk_pixel"] = function (b, g) {
    const x = g.valueToCode(b, "X", J.ORDER_NONE) || "0";
    const y = g.valueToCode(b, "Y", J.ORDER_NONE) || "0";
    return ["(__sys('pixel', {x:" + x + ", y:" + y + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_sysinfo"] = function (b) {
    return ["(__sys('sysinfo', {what:'" + b.getFieldValue("WHAT") + "'}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_battery"] = function () {
    return ["(__sys('battery', {}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_special_dir"] = function (b) {
    return ["(__sys('special_dir', {name:'" + b.getFieldValue("NAME") + "'}).path || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_beep"] = function (b, g) {
    const f = g.valueToCode(b, "FREQ", J.ORDER_NONE) || "800";
    const ms = g.valueToCode(b, "MS", J.ORDER_NONE) || "200";
    return "__sys('beep', {freq:" + f + ", ms:" + ms + "});\n";
  };
  J.forBlock["dk_speak"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return "__sys('speak', {text:" + v + "});\n";
  };
  J.forBlock["dk_lock"] = function () {
    return "__sys('lock', {});\n";
  };
  J.forBlock["dk_file_read"] = function (b, g) {
    const v = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return ["(__sys('file_read', {path:" + v + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_file_write"] = function (b, g) {
    const p = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    const t = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return "__sys('file_write', {path:" + p + ", text:" + t + ", mode:'" +
      b.getFieldValue("MODE") + "'});\n";
  };
  J.forBlock["dk_file_list"] = function (b, g) {
    const v = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return ["(__sys('file_list', {path:" + v + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_file_exists"] = function (b, g) {
    const v = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return ["(__sys('file_exists', {path:" + v + "}).exists)", J.ORDER_NONE];
  };
  J.forBlock["dk_folder_create"] = function (b, g) {
    const v = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return "__sys('folder_create', {path:" + v + "});\n";
  };
  J.forBlock["dk_recycle"] = function (b, g) {
    const v = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return "__sys('recycle', {path:" + v + "});\n";
  };
  J.forBlock["dk_http_get"] = function (b, g) {
    const v = g.valueToCode(b, "URL", J.ORDER_NONE) || "''";
    return ["(__sys('http_get', {url:" + v + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_win_geom"] = function (b, g) {
    const v = g.valueToCode(b, "MATCH", J.ORDER_NONE) || "''";
    return ["(__sys('win_geom', {match:" + v + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_win_move"] = function (b, g) {
    const m = g.valueToCode(b, "MATCH", J.ORDER_NONE) || "''";
    const x = g.valueToCode(b, "X", J.ORDER_NONE) || "0";
    const y = g.valueToCode(b, "Y", J.ORDER_NONE) || "0";
    const w = g.valueToCode(b, "W", J.ORDER_NONE) || "0";
    const h = g.valueToCode(b, "H", J.ORDER_NONE) || "0";
    return "__sys('win_move', {match:" + m + ", x:" + x + ", y:" + y + ", w:" + w + ", h:" + h + "});\n";
  };
  J.forBlock["dk_win_top"] = function (b, g) {
    const m = g.valueToCode(b, "MATCH", J.ORDER_NONE) || "''";
    return "__sys('win_top', {match:" + m + ", on:" +
      (b.getFieldValue("ON") === "on" ? "true" : "false") + "});\n";
  };
  J.forBlock["dk_win_click"] = function (b, g) {
    const m = g.valueToCode(b, "MATCH", J.ORDER_NONE) || "''";
    const x = g.valueToCode(b, "X", J.ORDER_NONE) || "0";
    const y = g.valueToCode(b, "Y", J.ORDER_NONE) || "0";
    return "__sys('win_click', {match:" + m + ", x:" + x + ", y:" + y +
      ", button:'" + b.getFieldValue("BUTTON") + "'});\n";
  };
  J.forBlock["dk_win_wait"] = function (b, g) {
    const m = g.valueToCode(b, "MATCH", J.ORDER_NONE) || "''";
    const t = g.valueToCode(b, "TIMEOUT", J.ORDER_NONE) || "10";
    return ["(__sys('win_wait', {match:" + m + ", timeout:" + t +
      ", mode:'" + b.getFieldValue("MODE") + "'}).found)", J.ORDER_NONE];
  };
  J.forBlock["dk_win_shot"] = function (b, g) {
    const m = g.valueToCode(b, "MATCH", J.ORDER_NONE) || "''";
    const p = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return "__sys('win_shot', {match:" + m + ", path:" + p + "});\n";
  };
  J.forBlock["dk_find_color"] = function (b, g) {
    const x = g.valueToCode(b, "X", J.ORDER_NONE) || "0";
    const y = g.valueToCode(b, "Y", J.ORDER_NONE) || "0";
    const w = g.valueToCode(b, "W", J.ORDER_NONE) || "100";
    const h = g.valueToCode(b, "H", J.ORDER_NONE) || "100";
    const c = g.valueToCode(b, "COLOR", J.ORDER_NONE) || "'#000000'";
    const tol = g.valueToCode(b, "TOL", J.ORDER_NONE) || "0";
    return ["(__sys('find_color', {x:" + x + ", y:" + y + ", w:" + w + ", h:" + h +
      ", color:" + c + ", tolerance:" + tol + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_file_copy"] = function (b, g) {
    const s = g.valueToCode(b, "SRC", J.ORDER_NONE) || "''";
    const d = g.valueToCode(b, "DST", J.ORDER_NONE) || "''";
    return "__sys('file_copy', {src:" + s + ", dst:" + d + ", overwrite:" +
      (b.getFieldValue("OVER") === "yes") + "});\n";
  };
  J.forBlock["dk_file_move"] = function (b, g) {
    const s = g.valueToCode(b, "SRC", J.ORDER_NONE) || "''";
    const d = g.valueToCode(b, "DST", J.ORDER_NONE) || "''";
    return "__sys('file_move', {src:" + s + ", dst:" + d + ", overwrite:" +
      (b.getFieldValue("OVER") === "yes") + "});\n";
  };
  J.forBlock["dk_file_find"] = function (b, g) {
    const p = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    const n = g.valueToCode(b, "PATTERN", J.ORDER_NONE) || "''";
    return ["(__sys('file_find', {path:" + p + ", pattern:" + n + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_file_info"] = function (b, g) {
    const p = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return ["(__sys('file_info', {path:" + p + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_zip_make"] = function (b, g) {
    const s = g.valueToCode(b, "SRC", J.ORDER_NONE) || "''";
    const d = g.valueToCode(b, "DST", J.ORDER_NONE) || "''";
    return "__sys('zip_make', {src:" + s + ", dst:" + d + "});\n";
  };
  J.forBlock["dk_zip_extract"] = function (b, g) {
    const s = g.valueToCode(b, "SRC", J.ORDER_NONE) || "''";
    const d = g.valueToCode(b, "DST", J.ORDER_NONE) || "''";
    return "__sys('zip_extract', {src:" + s + ", dst:" + d + "});\n";
  };
  J.forBlock["dk_download"] = function (b, g) {
    const u = g.valueToCode(b, "URL", J.ORDER_NONE) || "''";
    const p = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return "__sys('download', {url:" + u + ", path:" + p + ", overwrite:" +
      (b.getFieldValue("OVER") === "yes") + "});\n";
  };
  J.forBlock["dk_proc_list"] = function (b, g) {
    const v = g.valueToCode(b, "FILTER", J.ORDER_NONE) || "''";
    return ["(__sys('proc_list', {filter:" + v + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_proc_kill"] = function (b, g) {
    const v = g.valueToCode(b, "NAME", J.ORDER_NONE) || "''";
    return "__sys('proc_kill', {name:" + v + "});\n";
  };
  J.forBlock["dk_run_cmd"] = function (b, g) {
    const c = g.valueToCode(b, "CMD", J.ORDER_NONE) || "''";
    const t = g.valueToCode(b, "TIMEOUT", J.ORDER_NONE) || "15";
    return ["(__sys('run_cmd', {cmd:" + c + ", timeout:" + t + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_perf"] = function () {
    return ["(__sys('perf', {}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_display"] = function () {
    return ["(__sys('display_info', {}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_play_sound"] = function (b, g) {
    const v = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    return "__sys('play_sound', {path:" + v + "});\n";
  };
  J.forBlock["dk_msgbox"] = function (b, g) {
    const t = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    const ti = g.valueToCode(b, "TITLE", J.ORDER_NONE) || "''";
    return "__sys('msgbox', {text:" + t + ", title:" + ti + ", kind:'" +
      b.getFieldValue("KIND") + "'});\n";
  };
  J.forBlock["dk_mouse_down"] = function (b) {
    return "__sys('mouse_down', {button:'" + b.getFieldValue("BUTTON") + "'});\n";
  };
  J.forBlock["dk_mouse_up"] = function (b) {
    return "__sys('mouse_up', {button:'" + b.getFieldValue("BUTTON") + "'});\n";
  };
  J.forBlock["dk_key_down"] = function (b) {
    return "__sys('key_down', {key:" + JSON.stringify(b.getFieldValue("KEY") || "shift") + "});\n";
  };
  J.forBlock["dk_key_up"] = function (b) {
    return "__sys('key_up', {key:" + JSON.stringify(b.getFieldValue("KEY") || "shift") + "});\n";
  };
  J.forBlock["dk_http_post"] = function (b, g) {
    const u = g.valueToCode(b, "URL", J.ORDER_NONE) || "''";
    const d = g.valueToCode(b, "BODY", J.ORDER_NONE) || "''";
    return ["(__sys('http_post', {url:" + u + ", body:" + d + "}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_port"] = function (b, g) {
    const h = g.valueToCode(b, "HOST", J.ORDER_NONE) || "'127.0.0.1'";
    const p = g.valueToCode(b, "PORT", J.ORDER_NONE) || "80";
    return ["(__sys('port_test', {host:" + h + ", port:" + p + "}).open)", J.ORDER_NONE];
  };
  J.forBlock["dk_wifi"] = function () {
    return ["(__sys('wifi_ssid', {}).text || '')", J.ORDER_NONE];
  };
  J.forBlock["dk_json_get"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return ["__jsonGet(" + v + ", " + JSON.stringify(b.getFieldValue("KEY") || "") + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_regex_find"] = function (b, g) {
    const t = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    const p = g.valueToCode(b, "PATTERN", J.ORDER_NONE) || "''";
    return ["__reFind(" + t + ", " + p + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_regex_test"] = function (b, g) {
    const t = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    const p = g.valueToCode(b, "PATTERN", J.ORDER_NONE) || "''";
    return ["__reTest(" + t + ", " + p + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_regex_replace"] = function (b, g) {
    const t = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    const p = g.valueToCode(b, "PATTERN", J.ORDER_NONE) || "''";
    const r = g.valueToCode(b, "REPL", J.ORDER_NONE) || "''";
    return ["__reReplace(" + t + ", " + p + ", " + r + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_b64e"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return ["__b64e(" + v + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_b64d"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return ["__b64d(" + v + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_url_e"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return ["encodeURIComponent(String(" + v + "))", J.ORDER_NONE];
  };
  J.forBlock["dk_url_d"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return ["__urlDecode(" + v + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_sha256"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return ["__sha256(" + v + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_date"] = function (b) {
    return ["__date(" + JSON.stringify(b.getFieldValue("FMT") || "") + ")", J.ORDER_NONE];
  };
  J.forBlock["text_print"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return "__log(" + v + ");\n";
  };
  // 事件帽子块本身不出代码；生成器返回空串后，Blockly 会自动接上它后面那串。
  // 手动运行时帽子块会被临时禁用，触发时只保留命中的那一个。
  ["dk_when_hotkey", "dk_when_every", "dk_when_daily", "dk_when_window", "dk_when_file"]
    .forEach((t) => { J.forBlock[t] = function () { return ""; }; });
  J.forBlock["dk_event_value"] = function () {
    return ["(typeof __dk_event !== 'undefined' && __dk_event ? String(__dk_event.value || '') : '')", J.ORDER_NONE];
  };
  J.forBlock["dk_event_type"] = function () {
    return ["(typeof __dk_event !== 'undefined' && __dk_event ? String(__dk_event.type || '') : '')", J.ORDER_NONE];
  };
  J.forBlock["dk_on_button"] = function () { return ""; };
  J.forBlock["dk_on_start"] = function () { return ""; };
  J.forBlock["dk_input_value"] = function (b) {
    return ["__dk_input(" + JSON.stringify(b.getFieldValue("KEY") || "") + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_store_get"] = function (b, g) {
    const d = g.valueToCode(b, "DEF", J.ORDER_NONE) || "''";
    return ["__dk_storeGet(" + JSON.stringify(b.getFieldValue("KEY") || "key") + ", " + d + ")", J.ORDER_NONE];
  };
  J.forBlock["dk_store_set"] = function (b, g) {
    const v = g.valueToCode(b, "VALUE", J.ORDER_NONE) || "''";
    return "__dk_storeSet(" + JSON.stringify(b.getFieldValue("KEY") || "key") + ", " + v + ");\n";
  };
  J.forBlock["dk_result"] = function (b, g) {
    const v = g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''";
    return "__dk_result(" + v + ");\n";
  };

  if (typeof blkCapDefs === "function") blkCapDefs(B, J);

  BLK.theme = B.Theme.defineTheme("dailykit", {
    base: B.Themes.Zelos,
    componentStyles: {
      workspaceBackgroundColour: "#0b0e14",
      toolboxBackgroundColour: "#12161f",
      toolboxForegroundColour: "#dfe6f5",
      flyoutBackgroundColour: "#0f131b",
      flyoutForegroundColour: "#cbd5e6",
      flyoutOpacity: 1,
      scrollbarColour: "#39424f",
      scrollbarOpacity: 0.7,
      insertionMarkerColour: "#7c8cff",
      insertionMarkerOpacity: 0.55,
      markerColour: "#ffb27a",
      cursorColour: "#7c8cff",
    },
  });

  BLK.toolbox = (typeof blkCapToolbox === "function") ? blkCapToolbox() : { kind: "categoryToolbox", contents: [] };
}

/* ---------- 运行沙箱 ---------- */
function blkWorkerSource(code) {
  return dkWorkerSource(code);
}

const BLK_DANGER = ["dk_open", "dk_launch", "dk_mouse_move", "dk_mouse_click", "dk_mouse_drag",
  "dk_mouse_scroll", "dk_mouse_down", "dk_mouse_up", "dk_key", "dk_key_down", "dk_key_up",
  "dk_type", "dk_win_do", "dk_win_move", "dk_win_top", "dk_win_click", "dk_screenshot",
  "dk_win_shot", "dk_find_color", "dk_file_read", "dk_file_write", "dk_file_copy",
  "dk_file_move", "dk_folder_create", "dk_recycle", "dk_zip_make", "dk_zip_extract",
  "dk_download", "dk_proc_kill", "dk_run_cmd", "dk_play_sound", "dk_msgbox", "dk_lock",
  "dk_http_get", "dk_http_post", "dk_port", "dk_volume", "dk_clip_set"];

const BLK_DANGER_NAMES = {
  dk_open: "打开文件或网址", dk_launch: "启动程序",
  dk_mouse_move: "移动鼠标", dk_mouse_click: "点击鼠标", dk_mouse_drag: "拖拽鼠标",
  dk_mouse_scroll: "滚动滚轮", dk_mouse_down: "按住鼠标", dk_mouse_up: "松开鼠标",
  dk_key: "按键", dk_key_down: "按住按键", dk_key_up: "松开按键", dk_type: "输入文字",
  dk_win_do: "激活 / 关闭窗口", dk_win_move: "移动窗口", dk_win_top: "窗口置顶",
  dk_win_click: "在窗口里点击", dk_screenshot: "屏幕截图", dk_win_shot: "窗口截图",
  dk_find_color: "在屏幕上找颜色",
  dk_file_read: "读取文件", dk_file_write: "写入文件", dk_file_copy: "复制文件",
  dk_file_move: "移动文件", dk_folder_create: "新建文件夹", dk_recycle: "把文件移到回收站",
  dk_zip_make: "压缩文件", dk_zip_extract: "解压文件", dk_download: "下载文件",
  dk_proc_kill: "结束进程", dk_run_cmd: "运行命令", dk_play_sound: "播放声音",
  dk_msgbox: "弹窗", dk_lock: "锁定屏幕", dk_http_get: "访问网址", dk_http_post: "发送 POST 请求",
  dk_port: "探测端口", dk_volume: "调整音量", dk_clip_set: "改剪贴板",
};

function blkDangerTypes() {
  if (!BLK.ws) return [];
  const seen = {};
  BLK.ws.getAllBlocks(false).forEach((b) => {
    if (BLK_DANGER.indexOf(b.type) >= 0) seen[b.type] = 1;
  });
  return Object.keys(seen);
}

function blkAskDanger(then) {
  const list = blkDangerTypes().map((t) =>
    "<li>" + esc(BLK_DANGER_NAMES[t] || t) + "</li>").join("");
  const m = modal(
    '<div class="blk-warn"><div class="hint">这段积木会真的操作你的电脑：</div>' +
      '<ul>' + list + '</ul>' +
      '<div class="hint">运行中想停：点「■ 停止」，或者<b>把鼠标甩到屏幕左上角</b>（那是急停区）。</div></div>',
    {
      title: "会操作你的电脑",
      footer: '<div class="spacer"></div><button class="btn" id="blkWarnNo">取消</button>' +
        '<button class="btn primary" id="blkWarnGo">我明白，运行</button>',
    }
  );
  const no = $("#blkWarnNo", m.root), go = $("#blkWarnGo", m.root);
  if (no) no.onclick = () => m.close();
  if (go) go.onclick = () => {
    m.close();
    BLK.ack = true;
    then();
  };
}

function blkRun() {
  if (!BLK.ws) return;
  if (BLK.running) return;
  if (!BLK.ack && blkDangerTypes().length) {
    blkAskDanger(blkRun);
    return;
  }
  let code = "";
  try {
    code = blkManualCode();
  } catch (e) {
    toast("生成代码失败：" + e.message, "err");
    return;
  }
  if (!code || !code.trim()) {
    if (blkTriggerEntries().length) toast("这段程序靠事件运行：先点「🔔 启用触发」", "err");
    else toast("画布上还没有积木", "err");
    return;
  }
  blkLogClear();
  blkLogNote("▶ 开始运行");
  blkStart(code);
}

function blkStart(code) {
  if (BLK.running || !code) return;
  const blob = new Blob([blkWorkerSource(code)], { type: "text/javascript" });
  const url = URL.createObjectURL(blob);
  let w;
  try {
    w = new Worker(url);
  } catch (e) {
    URL.revokeObjectURL(url);
    toast("无法启动沙箱：" + e.message, "err");
    return;
  }
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  BLK.worker = w;
  BLK.running = true;
  blkSyncRun();
  w.onmessage = (ev) => {
    const d = ev.data || {};
    if (d.t === "log") blkLog(String(d.v));
    else if (d.t === "toast") toast(String(d.v));
    else if (d.t === "err") {
      blkLog("✖ " + d.v, "err");
      toast("运行出错：" + d.v, "err");
    } else if (d.t === "done") {
      blkLogNote("■ 运行结束");
      blkFinish();
    }
  };
  w.onerror = (e) => {
    blkLog("✖ " + (e.message || "运行出错"), "err");
    blkFinish();
  };
}

/* ---------- 事件触发 ---------- */
const BLK_HATS = ["dk_when_hotkey", "dk_when_every", "dk_when_daily", "dk_when_window",
  "dk_when_file", "dk_on_button", "dk_on_start"];

function blkHatSpec(b) {
  if (b.type === "dk_when_hotkey") {
    const key = (b.getFieldValue("KEY") || "").trim();
    return key ? { type: "hotkey", key: key } : null;
  }
  if (b.type === "dk_when_every") {
    const n = Number(b.getFieldValue("SEC"));
    const sec = Math.max(1, Math.round((isFinite(n) ? n : 5) * (b.getFieldValue("UNIT") === "min" ? 60 : 1)));
    return { type: "every", sec: sec };
  }
  if (b.type === "dk_when_daily") {
    const t = (b.getFieldValue("TIME") || "").trim();
    return /^([01]?\d|2[0-3]):[0-5]\d$/.test(t) ? { type: "daily", time: t } : null;
  }
  if (b.type === "dk_when_window") {
    const m = (b.getFieldValue("MATCH") || "").trim();
    return m ? { type: "window", match: m, state: b.getFieldValue("STATE") || "appear" } : null;
  }
  if (b.type === "dk_when_file") {
    const p = (b.getFieldValue("PATH") || "").trim();
    return p ? { type: "file", path: p, mode: b.getFieldValue("MODE") || "change" } : null;
  }
  return null;
}

function blkTriggerEntries() {
  if (!BLK.ws) return [];
  return BLK.ws.getTopBlocks(true).filter((b) => BLK_HATS.indexOf(b.type) >= 0)
    .map((b) => ({ block: b, spec: blkHatSpec(b) }));
}

function blkTriggerName(b) {
  if (!b) return "事件";
  if (b.type === "dk_when_hotkey") return "热键 " + (b.getFieldValue("KEY") || "");
  if (b.type === "dk_when_every") {
    return "每隔 " + (b.getFieldValue("SEC") || "?") + (b.getFieldValue("UNIT") === "min" ? " 分钟" : " 秒");
  }
  if (b.type === "dk_when_daily") return "每天 " + (b.getFieldValue("TIME") || "");
  if (b.type === "dk_when_window") {
    return "窗口" + (b.getFieldValue("STATE") === "gone" ? "消失" : "出现") + "：" + (b.getFieldValue("MATCH") || "");
  }
  if (b.type === "dk_when_file") {
    return "文件" + (b.getFieldValue("MODE") === "appear" ? "出现" : "变化") + "：" + (b.getFieldValue("PATH") || "");
  }
  return "事件";
}

function blkSyncWatch() {
  const b = $("#blkWatch");
  if (!b) return;
  b.textContent = BLK.watch ? "🔕 停用触发" : "🔔 启用触发";
  b.className = "btn" + (BLK.watch ? " primary" : "");
}

async function blkArm() {
  if (!BLK.ws) return;
  if (BLK.watch) { blkDisarm(); return; }
  if (BLK.running) { toast("先等当前运行结束再启用触发", "err"); return; }
  const entries = blkTriggerEntries();
  if (!entries.length) { toast("先拖一个「事件」积木（当…时）到画布上", "err"); return; }
  for (let i = 0; i < entries.length; i++) {
    if (!entries[i].spec) { toast("有一个事件积木填得不完整", "err"); return; }
    if (!entries[i].block.getNextBlock()) {
      toast("「" + blkTriggerName(entries[i].block) + "」后面还没接积木", "err");
      return;
    }
  }
  if (!BLK.ack && blkDangerTypes().length) { blkAskDanger(blkArm); return; }
  const triggers = entries.map((e) => Object.assign({ id: e.block.id }, e.spec));
  let r;
  try {
    r = await api("/api/blocks/watch", { method: "POST", body: { action: "arm", triggers: triggers } });
  } catch (e) {
    toast("启用触发失败：" + e.message, "err");
    return;
  }
  const d = (r && r.data) || {};
  if (!d.armed) { toast((d.errors && d.errors[0]) || "启用触发失败", "err"); return; }
  BLK.watch = true;
  BLK.watchFails = 0;
  BLK.lastFire = {};
  BLK.watchMap = {};
  entries.forEach((e) => {
    BLK.watchMap[e.block.id] = { type: e.spec.type, name: blkTriggerName(e.block) };
  });
  if (BLK.watchTimer) clearInterval(BLK.watchTimer);
  BLK.watchTimer = setInterval(blkWatchTick, 600);
  blkSyncWatch();
  blkLogNote("🔔 已启用 " + d.count + " 个触发器" +
    (d.hotkeys && d.hotkeys.length ? "（热键 " + d.hotkeys.join(" / ") + "）" : ""));
  if (d.errors && d.errors.length) {
    d.errors.forEach((x) => blkLogNote("⚠ " + x));
    toast(d.errors[0], "err");
  } else {
    toast("已启用事件触发", "ok");
  }
}

function blkDisarm(silent) {
  const was = BLK.watch;
  if (BLK.watchTimer) { clearInterval(BLK.watchTimer); BLK.watchTimer = null; }
  BLK.watch = false;
  BLK.watchMap = {};
  BLK.lastFire = {};
  BLK.watchFails = 0;
  BLK.polling = false;
  if (was) api("/api/blocks/watch", { method: "POST", body: { action: "off" } }).catch(() => {});
  blkSyncWatch();
  if (was && !silent) blkLogNote("🔕 已停用触发");
}

// 关页面 / 刷新时立刻解除；页面崩溃则由服务端超时兜底。
window.addEventListener("pagehide", () => {
  if (!BLK.watch) return;
  try {
    const body = new Blob([JSON.stringify({ action: "off" })], { type: "application/json" });
    navigator.sendBeacon("/api/blocks/watch", body);
  } catch (e) { /* 忽略，服务端会超时解除 */ }
  if (BLK.watchTimer) { clearInterval(BLK.watchTimer); BLK.watchTimer = null; }
  BLK.watch = false;
  BLK.watchMap = {};
  BLK.lastFire = {};
  BLK.watchFails = 0;
  BLK.polling = false;
  blkSyncWatch();
});

function blkWatchTick() {
  if (!BLK.watch || BLK.polling) return;
  BLK.polling = true;
  api("/api/blocks/watch", { method: "POST", body: { action: "poll" } }).then((r) => {
    if (!BLK.watch) return;
    BLK.watchFails = 0;
    const d = (r && r.data) || {};
    if (!d.armed) {
      blkDisarm(true);
      blkLogNote("🔕 触发已失效（页面或服务已重置）");
      return;
    }
    (d.events || []).forEach(blkFire);
  }).catch((e) => {
    if (!BLK.watch) return;
    BLK.watchFails++;
    if (BLK.watchFails >= 5) {
      blkDisarm(true);
      blkLogNote("✖ 触发已停用：" + e.message, "err");
    }
  }).finally(() => { BLK.polling = false; });
}

function blkFire(ev) {
  if (!BLK.watch || !BLK.ws || !ev || !ev.id) return;
  const info = BLK.watchMap[ev.id] || { type: ev.type || "", name: "事件" };
  const now = Date.now();
  if (now - (BLK.lastFire[ev.id] || 0) < 1500) return;
  if (BLK.running) { blkLogNote("… 忙，跳过一次：" + info.name); return; }
  const block = BLK.ws.getBlockById(ev.id);
  const next = block && block.getNextBlock();
  if (!next) { blkLogNote("… 触发器已删除或后面没接积木：" + info.name); return; }
  let code = "";
  try {
    code = blkEventCode(ev.id);
  } catch (e) {
    blkLogNote("✖ 生成触发代码失败：" + e.message, "err");
    return;
  }
  if (!code || !code.trim()) return;
  BLK.lastFire[ev.id] = now;
  blkLogNote("🔔 触发：" + info.name + (ev.value ? "（" + ev.value + "）" : ""));
  blkStart("var __dk_event = " + JSON.stringify({
    type: ev.type || info.type, value: ev.value || "", at: ev.at || 0,
  }) + ";\n" + code);
}

// 复制选中的顶层积木到临时工作区再生成代码：
// 主工作区不动，Blockly 也不会把没选中的帽子块和手动程序拼进来。
function blkCodeFromBlocks(keep) {
  const src = Blockly.Xml.workspaceToDom(BLK.ws);
  const doc = src.ownerDocument || document;
  const xml = doc.createElement("xml");
  Array.from(src.children).forEach((node) => {
    const tag = String(node.tagName || "").toLowerCase();
    if (tag === "variables") {
      xml.appendChild(node.cloneNode(true));
    } else if (tag === "block") {
      const b = BLK.ws.getBlockById(node.getAttribute("id") || "");
      if (b && keep(b)) xml.appendChild(node.cloneNode(true));
    }
  });
  const tmp = new Blockly.Workspace();
  try {
    Blockly.Xml.domToWorkspace(xml, tmp);
    return Blockly.JavaScript.workspaceToCode(tmp) || "";
  } finally {
    tmp.dispose();
  }
}

function blkManualCode() {
  return blkCodeFromBlocks((b) => BLK_HATS.indexOf(b.type) < 0);
}

function blkEventCode(hatId) {
  return blkCodeFromBlocks((b) =>
    b.id === hatId || b.type === "procedures_defnoreturn" || b.type === "procedures_defreturn");
}

function blkFinish() {
  if (BLK.worker) {
    BLK.worker.terminate();
    BLK.worker = null;
  }
  BLK.running = false;
  blkSyncRun();
}

function blkStop() {
  if (!BLK.running) return;
  blkFinish();
  blkLogNote("■ 已手动停止");
}

function blkSyncRun() {
  const run = $("#blkRun"), stop = $("#blkStop");
  if (run) run.disabled = BLK.running;
  if (stop) stop.disabled = !BLK.running;
}

/* ---------- 输出面板 ---------- */
function blkLog(text, cls) {
  BLK.logs.push({ text: String(text), cls: cls || "" });
  if (BLK.logs.length > 500) BLK.logs.splice(0, BLK.logs.length - 500);
  const box = $("#blkOut");
  if (!box) return;
  const d = document.createElement("div");
  d.className = "blk-line" + (cls ? " " + cls : "");
  d.textContent = text;
  box.appendChild(d);
  while (box.children.length > 500) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
}

function blkLogNote(text) { blkLog(text, "note"); }

function blkLogClear() {
  BLK.logs = [];
  const box = $("#blkOut");
  if (box) box.innerHTML = "";
}

function blkLogReplay() {
  BLK.logs.forEach((l) => {
    const box = $("#blkOut");
    if (!box) return;
    const d = document.createElement("div");
    d.className = "blk-line" + (l.cls ? " " + l.cls : "");
    d.textContent = l.text;
    box.appendChild(d);
  });
  const box = $("#blkOut");
  if (box) box.scrollTop = box.scrollHeight;
}

/* ---------- 工作区 ---------- */
function blkXmlText(dom) {
  if (Blockly.Xml && Blockly.Xml.domToText) return Blockly.Xml.domToText(dom);
  return Blockly.utils.xml.domToText(dom);
}

function blkSnapshot() {
  if (!BLK.ws) return;
  try {
    BLK.xml = blkXmlText(Blockly.Xml.workspaceToDom(BLK.ws));
  } catch (e) { /* 忽略序列化异常 */ }
}

function blkRestore(xml) {
  if (!BLK.ws || !xml) return;
  try {
    const dom = Blockly.utils.xml.textToDom(xml);
    Blockly.Xml.domToWorkspace(dom, BLK.ws);
  } catch (e) {
    toast("积木内容读取失败：" + e.message, "err");
  }
}

function blkAutosave() {
  clearTimeout(BLK.saveTimer);
  BLK.saveTimer = setTimeout(() => {
    blkSnapshot();
    try { localStorage.setItem(BLK_KEY, BLK.xml || ""); } catch (e) { /* 空间不足就算了 */ }
    try { localStorage.setItem(BLK_PMETA_KEY, JSON.stringify(BLK.pmeta || null)); } catch (e) { /* 同上 */ }
  }, 800);
}

function blkBindResize() {
  if (BLK.resized) return;
  BLK.resized = true;
  window.addEventListener("resize", () => {
    if (BLK.ws) { try { Blockly.svgResize(BLK.ws); } catch (e) { /* 忽略 */ } }
  });
}

/* ---------- 页面 ---------- */
function renderBlocksView(box) {
  blkStyle();
  blkBindResize();
  if (!BLK.lib) {
    box.innerHTML = '<div class="card blk-loading">正在加载积木引擎…</div>';
    blkLib().then(() => {
      if (App.view === "blocks") renderBlocksView($("#view"));
    }).catch((e) => {
      box.innerHTML = '<div class="card"><div class="hint">积木引擎加载失败：' +
        esc(e.message) + '</div></div>';
    });
    return;
  }

  if (BLK.running) blkFinish();
  blkDisarm(true);
  blkSnapshot();
  if (BLK.ws) {
    try { BLK.ws.dispose(); } catch (e) { /* 忽略 */ }
    BLK.ws = null;
  }

  box.innerHTML =
    '<div class="card blk-bar">' +
      '<input class="inp" id="blkName" placeholder="工程名字" maxlength="60">' +
      '<button class="btn primary" id="blkRun">▶ 运行</button>' +
      '<button class="btn" id="blkStop" disabled>■ 停止</button>' +
      '<button class="btn" id="blkWatch">🔔 启用触发</button>' +
      '<button class="btn" id="blkPlugin">🧩 插件</button>' +
      '<div class="spacer"></div>' +
      '<button class="btn ghost" id="blkSave">保存</button>' +
      '<button class="btn ghost" id="blkOpen">打开</button>' +
      '<button class="btn ghost" id="blkDemo">示例</button>' +
      '<button class="btn ghost" id="blkClear">清空</button>' +
      '<button class="btn ghost" id="blkCode">看代码</button>' +
      '<button class="btn ghost" id="blkDl">下载 .js</button>' +
    '</div>' +
    '<div class="blk-tip">从左边分类里拖积木到画布，拼好点「运行」——代码在本地沙箱里跑，输出在下方。' +
      '想做能装进侧边栏的小插件，就用「插件」分类的按钮/输入/数据积木，再点「🧩 插件」填页面、装进插件列表。' +
      '「事件」分类可以按热键、定时、窗口出现、文件变化自动触发；点「🔔 启用触发」后页面要一直开着。' +
      '「电脑」几个分类会真的操作电脑（鼠标键盘、窗口、文件、网络）：第一次运行前会问一次；' +
      '急停就把鼠标甩到屏幕左上角，或点「■ 停止」。</div>' +
    '<div class="card" style="padding:8px">' +
      '<div class="blk-canvas" id="blkCanvas"></div>' +
    '</div>' +
    '<div class="card blk-out-card">' +
      '<div class="blk-out-head"><b>输出</b><span class="hint">最多保留 500 行</span>' +
        '<div class="spacer"></div>' +
        '<button class="btn sm ghost" id="blkOutClear">清空输出</button></div>' +
      '<div class="blk-out" id="blkOut"></div>' +
    '</div>';

  const name = $("#blkName");
  name.value = BLK.name || "未命名积木";
  name.oninput = () => { BLK.name = name.value.trim() || "未命名积木"; };

  try {
    BLK.ws = Blockly.inject("blkCanvas", {
      toolbox: BLK.toolbox,
      theme: BLK.theme,
      renderer: "zelos",
      media: "/web/vendor/blockly/media/",
      grid: { spacing: 26, length: 1, colour: "#1b2130", snap: true },
      zoom: { controls: true, wheel: true, startScale: 0.85, maxScale: 1.8, minScale: 0.35, scaleSpeed: 1.1, pinch: true },
      move: { scrollbars: true, drag: true, wheel: true },
      trashcan: true,
      sounds: false,
    });
  } catch (e) {
    box.innerHTML = '<div class="card"><div class="hint">积木画布启动失败：' + esc(e.message) + '</div></div>';
    return;
  }

  let xml = BLK.xml;
  if (!xml) {
    try { xml = localStorage.getItem(BLK_KEY) || ""; } catch (e) { xml = ""; }
  }
  if (!BLK.pmetaLoaded) {
    BLK.pmetaLoaded = true;
    try {
      const raw = localStorage.getItem(BLK_PMETA_KEY);
      if (raw) BLK.pmeta = JSON.parse(raw);
    } catch (e) { BLK.pmeta = null; }
  }
  blkRestore(xml);

  BLK.ws.addChangeListener(() => blkAutosave());

  $("#blkRun").onclick = blkRun;
  $("#blkStop").onclick = blkStop;
  $("#blkWatch").onclick = blkArm;
  $("#blkPlugin").onclick = blkPluginDialog;
  $("#blkSave").onclick = blkSave;
  $("#blkOpen").onclick = blkOpen;
  $("#blkDemo").onclick = blkDemo;
  $("#blkClear").onclick = () => {
    if (!BLK.ws || !BLK.ws.getAllBlocks(false).length) return;
    if (!confirm("清空画布上的所有积木？")) return;
    BLK.ws.clear();
    BLK.pmeta = null;
    try { localStorage.removeItem(BLK_PMETA_KEY); } catch (e) { /* 忽略 */ }
  };
  $("#blkCode").onclick = blkShowCode;
  $("#blkDl").onclick = blkDownload;
  $("#blkOutClear").onclick = blkLogClear;

  blkLogReplay();
  blkSyncRun();
  blkSyncWatch();
  setTimeout(() => { try { Blockly.svgResize(BLK.ws); } catch (e) { /* 忽略 */ } }, 80);
}

/* ---------- 积木插件 ---------- */
function blkPluginId(name) {
  let s = String(name || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 26);
  if (!s) s = "tool";
  return ("blk-" + s + "-" + Math.random().toString(36).slice(2, 6)).slice(0, 40);
}

function blkPluginIsProc(b) {
  return b.type === "procedures_defnoreturn" || b.type === "procedures_defreturn";
}

function blkPluginRowHtml(kind, item) {
  const isInput = kind === "input";
  return '<div class="blk-pm-row" data-kind="' + kind + '">' +
    '<input class="inp" data-k="label" maxlength="40" placeholder="' +
      (isInput ? "输入框标题" : "按钮文字") + '" value="' + esc(item.label || "") + '">' +
    (isInput ? '<input class="inp" data-k="placeholder" maxlength="60" placeholder="提示文字（可空）" value="' +
      esc(item.placeholder || "") + '">' : "") +
    '<input class="inp key" data-k="key" readonly title="积木用这个键名绑定" value="' + esc(item.key || "") + '">' +
    '<button class="btn sm ghost" data-del="1" title="删除">✕</button></div>';
}

function blkPluginReadRows(root, sel, kind) {
  return $$(sel + " .blk-pm-row", root).map((row, i) => ({
    key: (row.querySelector('[data-k="key"]') || {}).value || "",
    label: ((row.querySelector('[data-k="label"]') || {}).value || "").trim(),
    placeholder: ((row.querySelector('[data-k="placeholder"]') || {}).value || "").trim(),
    primary: kind === "button" && i === 0,
  }));
}

function blkPluginDialog() {
  if (!BLK.ws) return;
  const meta = blkPluginMeta();
  const m = modal(
    '<div class="blk-pm-load"><select id="pmLoad"><option value="">载入已装积木插件…</option></select></div>' +
    '<div class="blk-pm-grid">' +
      '<label>插件名<input class="inp" id="pmName" maxlength="40" value="' + esc(meta.name) + '"></label>' +
      '<label>插件 ID（留空自动生成）<input class="inp" id="pmId" maxlength="40" value="' + esc(meta.id) + '"></label>' +
      '<label>图标（一个 emoji）<input class="inp" id="pmIcon" maxlength="4" value="' + esc(meta.icon) + '"></label>' +
      '<label>版本<input class="inp" id="pmVer" maxlength="20" value="' + esc(meta.version) + '"></label>' +
    '</div>' +
    '<label style="display:flex;flex-direction:column;gap:4px;font-size:.76rem;color:#98a2b6;margin-top:10px">' +
      '一句话说明<input class="inp" id="pmDesc" maxlength="200" value="' + esc(meta.description) + '"></label>' +
    '<div class="blk-pm-sec"><h4>插件页面</h4>' +
      '<div class="blk-pm-grid">' +
        '<label>页面标题<input class="inp" id="pmTitle" maxlength="60" value="' + esc(meta.page.title) + '"></label>' +
        '<label>页面说明<input class="inp" id="pmSub" maxlength="200" value="' + esc(meta.page.subtitle) + '"></label>' +
      '</div>' +
    '</div>' +
    '<div class="blk-pm-sec"><h4>输入框 <button class="btn sm ghost" id="pmAddInput">+ 添加</button></h4>' +
      '<div id="pmInputs">' + meta.page.inputs.map((x) => blkPluginRowHtml("input", x)).join("") + '</div></div>' +
    '<div class="blk-pm-sec"><h4>按钮 <button class="btn sm ghost" id="pmAddBtn">+ 添加</button></h4>' +
      '<div id="pmButtons">' + meta.page.buttons.map((x) => blkPluginRowHtml("button", x)).join("") + '</div></div>' +
    '<div class="blk-pm-hint">每个按钮会自动配一个「当按钮…被点击」帽子，把积木接在帽子下面即可。' +
      '想让插件一打开就跑，用「当插件启动」接一串。' +
      '装好后插件会出现在侧边栏，只有打开插件页面时才运行；插件数据保存在它自己的 data 目录里。</div>',
    {
      title: "🧩 做成积木插件", wide: true,
      footer: '<button class="btn ghost" id="pmCancel">取消</button>' +
        '<button class="btn primary" id="pmInstall">保存并安装</button>',
    }
  );
  const root = m.root;
  const nextKey = (sel, kind) => {
    const used = new Set(blkPluginReadRows(root, sel, kind).map((x) => x.key));
    let n = 1;
    const prefix = kind === "input" ? "in" : "btn";
    while (used.has(prefix + n)) n++;
    return prefix + n;
  };
  const add = (kind) => {
    const sel = kind === "input" ? "#pmInputs" : "#pmButtons";
    const box = $(sel, root);
    const key = nextKey(sel, kind);
    box.insertAdjacentHTML("beforeend", blkPluginRowHtml(kind,
      { key: key, label: kind === "input" ? "输入" + key.slice(2) : "按钮" + key.slice(3) }));
    blkPluginBindRows(root);
    // 让刚加上的按钮立刻能在画布上找到对应的帽子块
    const cur = blkPluginMeta();
    cur.page.inputs = blkPluginReadRows(root, "#pmInputs", "input");
    cur.page.buttons = blkPluginReadRows(root, "#pmButtons", "button");
    BLK.pmeta = cur;
    if (kind === "button") blkEnsureButtonHats([{ key: key }]);
  };
  $("#pmAddInput", root).onclick = () => add("input");
  $("#pmAddBtn", root).onclick = () => add("button");
  $("#pmCancel", root).onclick = m.close;
  blkPluginBindRows(root);

  api("/api/plugins").then((r) => {
    const sel = $("#pmLoad", root);
    if (!sel) return;
    (r.plugins || []).filter((p) => p.hasBlocks).forEach((p) => {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.name + "（" + p.id + "）";
      sel.appendChild(o);
    });
  }).catch(() => {});

  $("#pmLoad", root).onchange = async (e) => {
    const id = e.target.value;
    if (!id) return;
    try {
      const r = await api("/api/plugins/blocks/get?id=" + encodeURIComponent(id));
      m.close();
      BLK.pid = "";
      BLK.name = r.manifest.name;
      BLK.xml = r.xml || "";
      BLK.pmeta = {
        id: r.manifest.id, name: r.manifest.name, icon: r.manifest.icon,
        version: r.manifest.version, description: r.manifest.description, page: r.page,
      };
      renderBlocksView($("#view"));
      toast("已载入插件工程：" + r.manifest.name, "ok");
    } catch (err) { toast("载入失败：" + err.message, "err"); }
  };

  $("#pmInstall", root).onclick = async () => {
    const get = (id) => (($("#" + id, root) || {}).value || "").trim();
    const next = {
      id: get("pmId"),
      name: get("pmName"),
      icon: get("pmIcon") || "🧩",
      version: get("pmVer") || "1.0.0",
      description: get("pmDesc"),
      page: {
        title: get("pmTitle") || get("pmName"),
        subtitle: get("pmSub"),
        inputs: blkPluginReadRows(root, "#pmInputs", "input"),
        buttons: blkPluginReadRows(root, "#pmButtons", "button"),
      },
    };
    if (!next.name) return toast("插件名不能为空", "err");
    if (!next.id) next.id = blkPluginId(next.name);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(next.id)) return toast("插件 ID 只能包含字母、数字、- 和 _", "err");
    if (!next.page.buttons.length) return toast("至少加一个按钮", "err");
    for (const [kind, rows] of [["输入框", next.page.inputs], ["按钮", next.page.buttons]]) {
      const seen = new Set();
      for (const x of rows) {
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(x.key)) return toast(kind + "的键名不合法", "err");
        if (seen.has(x.key)) return toast(kind + "键名重复：" + x.key, "err");
        seen.add(x.key);
        if (!x.label) x.label = x.key;
      }
    }
    BLK.pmeta = next;
    const made = blkEnsureButtonHats(next.page.buttons);
    let acts;
    try {
      acts = blkPluginActions(next);
    } catch (e) {
      return toast("生成积木代码失败：" + e.message, "err");
    }
    const missing = next.page.buttons.filter((b) => !acts.actions[b.key]);
    if (missing.length && !confirm("这些按钮还没有接积木，点了不会有反应：\n\n" +
      missing.map((b) => "· " + b.label).join("\n") + "\n\n仍然安装？")) return;
    const danger = BLK.ws.getAllBlocks(false).some((b) => BLK_DANGER.indexOf(b.type) >= 0);
    blkSnapshot();
    try {
      const r = await api("/api/plugins/blocks/save", {
        method: "POST",
        body: {
          id: next.id, name: next.name, icon: next.icon, version: next.version,
          description: next.description, page: next.page,
          xml: BLK.xml || "", actions: acts.actions, start: acts.start, danger: danger,
        },
      });
      BLK.pmeta = { id: r.id, name: next.name, icon: next.icon, version: next.version,
        description: next.description, page: next.page };
      try { localStorage.setItem(BLK_PMETA_KEY, JSON.stringify(BLK.pmeta)); } catch (e) { /* 忽略 */ }
      m.close();
      toast("已安装积木插件「" + next.name + "」" + (made ? "，并生成了 " + made + " 个按钮帽子" : ""), "ok");
      if (r.error) toast("插件已写入，但加载出错：" + r.error, "err");
      if (typeof plRefresh === "function") await plRefresh();
      if (confirm("安装好了，现在打开插件页看看？")) go("plugin:" + r.id);
    } catch (err) { toast("安装失败：" + err.message, "err"); }
  };
}

function blkPluginBindRows(root) {
  $$(".blk-pm-row [data-del]", root).forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = "1";
    btn.onclick = () => {
      const row = btn.closest(".blk-pm-row");
      if (row) row.remove();
    };
  });
}

function blkEnsureButtonHats(buttons) {
  if (!BLK.ws) return 0;
  const have = new Set(BLK.ws.getTopBlocks(false)
    .filter((b) => b.type === "dk_on_button").map((b) => b.getFieldValue("KEY")));
  let made = 0;
  const base = BLK.ws.getTopBlocks(false).filter((b) => b.type === "dk_on_button").length;
  buttons.forEach((btn, i) => {
    if (!btn.key || have.has(btn.key)) return;
    const xml = '<xml xmlns="https://developers.google.com/blockly/xml">' +
      '<block type="dk_on_button" x="40" y="' + (640 + (base + made) * 150) + '">' +
      '<field name="KEY">' + esc(btn.key) + '</field></block></xml>';
    try {
      Blockly.Xml.domToWorkspace(Blockly.utils.xml.textToDom(xml), BLK.ws);
      made++;
    } catch (e) { /* 单个失败不影响安装 */ }
  });
  return made;
}

function blkPluginActions(meta) {
  const actions = {};
  const hats = {};
  BLK.ws.getTopBlocks(true).forEach((b) => {
    if (b.type === "dk_on_button") {
      const k = b.getFieldValue("KEY");
      if (k && b.getNextBlock() && !hats[k]) hats[k] = b;
    }
  });
  let n = 0;
  meta.page.buttons.forEach((btn) => {
    const hat = hats[btn.key];
    if (!hat) return;
    const code = blkCodeFromBlocks((b) => b.id === hat.id || blkPluginIsProc(b));
    if (!code.trim()) return;
    const name = "__dk_action_" + (n++);
    actions[btn.key] = { name: name, code: "function " + name + "() {\n" + code + "\n}" };
  });
  let start = null;
  const sh = BLK.ws.getTopBlocks(true).find((b) => b.type === "dk_on_start" && b.getNextBlock());
  if (sh) {
    const code = blkCodeFromBlocks((b) => b.id === sh.id || blkPluginIsProc(b));
    if (code.trim()) {
      const name = "__dk_start";
      start = { name: name, code: "function " + name + "() {\n" + code + "\n}" };
    }
  }
  return { actions: actions, start: start };
}

/* ---------- 保存 / 打开 ---------- */
async function blkSave() {
  if (!BLK.ws) return;
  blkSnapshot();
  const name = (($("#blkName") || {}).value || BLK.name || "未命名积木").trim() || "未命名积木";
  const n = BLK.ws.getAllBlocks(false).length;
  try {
    const r = await api("/api/projects", {
      method: "POST",
      body: {
        id: BLK.pid || undefined,
        name: name,
        kind: "blocks",
        data: { name: name, xml: BLK.xml, plugin: BLK.pmeta || null },
        summary: n + " 块积木",
      },
    });
    BLK.pid = r.id || BLK.pid;
    BLK.name = name;
    toast("积木工程已保存：" + name, "ok");
  } catch (e) {
    toast("保存失败：" + e.message, "err");
  }
}

function blkOpen() {
  const pick = (doc) => {
    const d = doc.data || {};
    BLK.pid = doc.id || "";
    BLK.name = d.name || doc.name || "未命名积木";
    BLK.xml = d.xml || "";
    BLK.pmeta = d.plugin || null;
    BLK.pmetaLoaded = true;
    BLK.logs = [];
    renderBlocksView($("#view"));
    toast("已打开：" + (doc.name || BLK.name), "ok");
  };
  if (typeof libPick === "function") {
    libPick({ kind: "blocks", title: "打开积木工程", emptyHint: "还没有保存过积木工程", onPick: pick });
    return;
  }
  api("/api/projects?kind=blocks").then((r) => {
    const list = r.projects || [];
    if (!list.length) return toast("还没有保存过积木工程", "err");
    const m = modal('<div class="data-rows" id="blkPick"></div>', { title: "打开积木工程" });
    const box = $("#blkPick", m.root);
    box.innerHTML = list.map((p) => '<div class="note-item" data-id="' + esc(p.id) + '">' +
      '<span class="dd">◈</span><span class="tt">' + esc(p.name) +
      "<br><span class='hint'>" + esc(p.summary || "") + "</span></span></div>").join("");
    $$(".note-item", box).forEach((it) => {
      it.onclick = async () => {
        try {
          const doc = await api("/api/project?id=" + encodeURIComponent(it.dataset.id));
          m.close();
          pick(doc);
        } catch (e) { toast("读取失败：" + e.message, "err"); }
      };
    });
  }).catch((e) => toast("读取失败：" + e.message, "err"));
}

/* ---------- 示例 / 代码 ---------- */
function blkDemoXml() {
  return [
    '<xml xmlns="https://developers.google.com/blockly/xml">',
    '  <variables><variable id="dk_cnt">计数</variable></variables>',
    '  <block type="variables_set" x="40" y="40">',
    '    <field name="VAR" id="dk_cnt">计数</field>',
    '    <value name="VALUE"><shadow type="math_number"><field name="NUM">0</field></shadow></value>',
    '    <next>',
    '      <block type="controls_repeat_ext">',
    '        <value name="TIMES"><shadow type="math_number"><field name="NUM">5</field></shadow></value>',
    '        <statement name="DO">',
    '          <block type="math_change">',
    '            <field name="VAR" id="dk_cnt">计数</field>',
    '            <value name="DELTA"><shadow type="math_number"><field name="NUM">1</field></shadow></value>',
    '            <next>',
    '              <block type="dkx_print">',
    '                <value name="TEXT">',
    '                  <block type="text_join">',
    '                    <mutation items="3"></mutation>',
    '                    <value name="ADD0"><block type="text"><field name="TEXT">第 </field></block></value>',
    '                    <value name="ADD1"><block type="variables_get"><field name="VAR" id="dk_cnt">计数</field></block></value>',
    '                    <value name="ADD2"><block type="text"><field name="TEXT"> 次</field></block></value>',
    '                  </block>',
    '                </value>',
    '                <next>',
    '                  <block type="controls_if">',
    '                    <value name="IF0">',
    '                      <block type="logic_compare">',
    '                        <field name="OP">GT</field>',
    '                        <value name="A"><block type="variables_get"><field name="VAR" id="dk_cnt">计数</field></block></value>',
    '                        <value name="B"><shadow type="math_number"><field name="NUM">3</field></shadow></value>',
    '                      </block>',
    '                    </value>',
    '                    <statement name="DO0">',
    '                      <block type="dkx_print">',
    '                        <value name="TEXT"><shadow type="text"><field name="TEXT">已经超过 3 了</field></shadow></value>',
    '                      </block>',
    '                    </statement>',
    '                  </block>',
    '                </next>',
    '              </block>',
    '            </next>',
    '          </block>',
    '        </statement>',
    '      </block>',
    '    </next>',
    '  </block>',
    '</xml>',
  ].join("\n");
}

function blkDemo() {
  if (!BLK.ws) return;
  const n = BLK.ws.getAllBlocks(false).length;
  if (n && !confirm("用示例替换画布上现有的 " + n + " 块积木？")) return;
  BLK.ws.clear();
  BLK.pmeta = null;
  try { localStorage.removeItem(BLK_PMETA_KEY); } catch (e) { /* 忽略 */ }
  try {
    Blockly.Xml.domToWorkspace(Blockly.utils.xml.textToDom(blkDemoXml()), BLK.ws);
    BLK.ws.zoomToFit();
    toast("示例已载入，点「运行」看看", "ok");
  } catch (e) {
    toast("示例载入失败：" + e.message, "err");
  }
}

function blkCodeText() {
  if (!BLK.ws) return "";
  try { return Blockly.JavaScript.workspaceToCode(BLK.ws); } catch (e) { return "// 生成失败：" + e.message; }
}

function blkShowCode() {
  const code = blkCodeText();
  const m = modal('<pre class="blk-code" id="blkCodeBox"></pre>', {
    title: "生成的 JavaScript",
    wide: true,
    footer: '<div class="spacer"></div><button class="btn" id="blkCopy">复制</button>',
  });
  const pre = $("#blkCodeBox", m.root);
  pre.textContent = code || "// 画布上还没有积木";
  const copy = $("#blkCopy", m.root);
  if (copy) copy.onclick = () => {
    if (navigator.clipboard) navigator.clipboard.writeText(code).then(() => toast("已复制", "ok"));
    else toast("当前环境不支持自动复制", "err");
  };
}

function blkDownload() {
  const code = blkCodeText();
  if (!code || !code.trim()) return toast("画布上还没有积木", "err");
  const blob = new Blob([code], { type: "text/javascript;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = ((BLK.name || "积木程序").replace(/[\\/:*?"<>|]/g, "_")) + ".js";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
