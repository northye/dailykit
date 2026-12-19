/* 能力目录驱动的新积木：分类块 + 通用兜底。旧积木定义仍保留，只是不再放进工具箱。 */

const BLK_CAP = { catalog: null, groups: {}, caps: [], loaded: false, failed: false };

function blkCapType(id) {
  return "dkx_" + String(id || "").replace(/[^A-Za-z0-9_]/g, "_");
}

function blkCapNormArg(a) {
  const x = a && typeof a === "object" ? a : {};
  return {
    name: String(x.name || "arg"),
    label: String(x.label || x.name || "参数"),
    type: String(x.type || "text"),
    default: x.default === undefined ? "" : x.default,
    where: x.where ? String(x.where) : "",
    options: Array.isArray(x.options) ? x.options.map((o) => [String(o[0]), String(o[1])]) : null,
  };
}

function blkCapNorm(c) {
  const x = c && typeof c === "object" ? c : {};
  return {
    id: String(x.id || ""),
    group: String(x.group || ""),
    title: String(x.title || x.id || "未命名能力"),
    kind: String(x.kind || ""),
    args: (Array.isArray(x.args) ? x.args : []).map(blkCapNormArg),
    result: String(x.result || "none"),
    danger: !!x.danger,
    desc: String(x.desc || ""),
    cmd: x.cmd ? String(x.cmd) : "",
    method: String(x.method || "GET").toUpperCase(),
    path: x.path ? String(x.path) : "",
    resultKey: x.resultKey ? String(x.resultKey) : "text",
    rawBody: !!x.rawBody,
    fixedBody: x.fixedBody && typeof x.fixedBody === "object" ? x.fixedBody : null,
  };
}

function blkLoadCatalog() {
  if (BLK_CAP.loaded) return Promise.resolve(true);
  BLK_CAP.loaded = true;
  return fetch("/api/blocks/catalog", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { groups: [], caps: [] }))
    .then((j) => {
      BLK_CAP.catalog = j && typeof j === "object" ? j : { groups: [], caps: [] };
      const groups = Array.isArray(BLK_CAP.catalog.groups) ? BLK_CAP.catalog.groups : [];
      BLK_CAP.groups = {};
      groups.forEach((g) => {
        if (g && g.id) BLK_CAP.groups[String(g.id)] = {
          id: String(g.id), name: String(g.name || g.id), colour: String(g.colour || "#7C8CFF"),
        };
      });
      BLK_CAP.caps = (Array.isArray(BLK_CAP.catalog.caps) ? BLK_CAP.catalog.caps : [])
        .map(blkCapNorm)
        .filter((c) => c.id && (c.kind === "api" || c.kind === "sys"));
      BLK_CAP.caps.forEach((c) => {
        c.type = blkCapType(c.id);
        if (!BLK_CAP.groups[c.group]) {
          BLK_CAP.groups[c.group] = { id: c.group, name: c.group || "其他", colour: "#7C8CFF" };
        }
      });
      return true;
    })
    .catch(() => {
      BLK_CAP.failed = true;
      BLK_CAP.catalog = { groups: [], caps: [] };
      BLK_CAP.caps = [];
      return false;
    });
}

function blkCapLocalDefs(J) {
  const B = window.Blockly;
  B.defineBlocksWithJsonArray([
    {
      type: "dkx_print",
      message0: "输出 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null, nextStatement: null,
      colour: "#7C8CFF", tooltip: "在下方输出区打印一行",
    },
    {
      type: "dkx_toast",
      message0: "弹提示 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null, nextStatement: null,
      colour: "#2EE6B0", tooltip: "在界面右上角弹出提示",
    },
    {
      type: "dkx_now",
      message0: "当前时间",
      output: "String", colour: "#00C2FF", tooltip: "返回类似 18:30:05 的时间",
    },
    {
      type: "dkx_wait",
      message0: "等待 %1 秒",
      args0: [{ type: "input_value", name: "SEC" }],
      previousStatement: null, nextStatement: null,
      colour: "#FF5D8F", tooltip: "可以写小数，例如 0.5；一次最多 60 秒",
    },
    {
      type: "dkx_json_get",
      message0: "从 JSON %1 取 %2",
      args0: [
        { type: "input_value", name: "TEXT" },
        { type: "field_input", name: "KEY", text: "name" },
      ],
      output: "String", colour: "#FF8C1A",
      tooltip: "支持点号路径，例如 data.items.0.name",
    },
    {
      type: "dkx_re_find",
      message0: "正则查找 %1 里 %2",
      args0: [
        { type: "input_value", name: "TEXT" },
        { type: "input_value", name: "PATTERN" },
      ],
      inputsInline: true, output: "String", colour: "#FF8C1A",
    },
    {
      type: "dkx_re_test",
      message0: "正则匹配 %1 是否包含 %2",
      args0: [
        { type: "input_value", name: "TEXT" },
        { type: "input_value", name: "PATTERN" },
      ],
      inputsInline: true, output: "Boolean", colour: "#FF8C1A",
    },
    {
      type: "dkx_re_replace",
      message0: "正则替换 %1 里 %2 为 %3",
      args0: [
        { type: "input_value", name: "TEXT" },
        { type: "input_value", name: "PATTERN" },
        { type: "input_value", name: "REPL" },
      ],
      output: "String", colour: "#FF8C1A",
    },
    {
      type: "dkx_b64e",
      message0: "Base64 编码 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String", colour: "#FF8C1A",
    },
    {
      type: "dkx_b64d",
      message0: "Base64 解码 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String", colour: "#FF8C1A",
    },
    {
      type: "dkx_url_e",
      message0: "网址编码 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String", colour: "#FF8C1A",
    },
    {
      type: "dkx_url_d",
      message0: "网址解码 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String", colour: "#FF8C1A",
    },
    {
      type: "dkx_sha256",
      message0: "SHA-256 %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      output: "String", colour: "#FF8C1A",
    },
    {
      type: "dkx_date",
      message0: "格式化时间 %1",
      args0: [{ type: "field_input", name: "FMT", text: "YYYY-MM-DD HH:mm:ss" }],
      output: "String", colour: "#FF8C1A",
    },
  ]);

  J.forBlock["dkx_print"] = function (b, g) {
    return "__log(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") + ");\n";
  };
  J.forBlock["dkx_toast"] = function (b, g) {
    return "__toast(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") + ");\n";
  };
  J.forBlock["dkx_now"] = function () { return ["__now()", J.ORDER_NONE]; };
  J.forBlock["dkx_wait"] = function (b, g) {
    return "__sleep(Number(" + (g.valueToCode(b, "SEC", J.ORDER_NONE) || "1") + ") * 1000);\n";
  };
  J.forBlock["dkx_json_get"] = function (b, g) {
    return ["__jsonGet(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") +
      ", " + JSON.stringify(b.getFieldValue("KEY") || "") + ")", J.ORDER_NONE];
  };
  J.forBlock["dkx_re_find"] = function (b, g) {
    return ["__reFind(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") +
      ", " + (g.valueToCode(b, "PATTERN", J.ORDER_NONE) || "''") + ")", J.ORDER_NONE];
  };
  J.forBlock["dkx_re_test"] = function (b, g) {
    return ["__reTest(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") +
      ", " + (g.valueToCode(b, "PATTERN", J.ORDER_NONE) || "''") + ")", J.ORDER_NONE];
  };
  J.forBlock["dkx_re_replace"] = function (b, g) {
    return ["__reReplace(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") +
      ", " + (g.valueToCode(b, "PATTERN", J.ORDER_NONE) || "''") +
      ", " + (g.valueToCode(b, "REPL", J.ORDER_NONE) || "''") + ")", J.ORDER_NONE];
  };
  J.forBlock["dkx_b64e"] = function (b, g) {
    return ["__b64e(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") + ")", J.ORDER_NONE];
  };
  J.forBlock["dkx_b64d"] = function (b, g) {
    return ["__b64d(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") + ")", J.ORDER_NONE];
  };
  J.forBlock["dkx_url_e"] = function (b, g) {
    return ["encodeURIComponent(String(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") + "))", J.ORDER_NONE];
  };
  J.forBlock["dkx_url_d"] = function (b, g) {
    return ["__urlDecode(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") + ")", J.ORDER_NONE];
  };
  J.forBlock["dkx_sha256"] = function (b, g) {
    return ["__sha256(" + (g.valueToCode(b, "TEXT", J.ORDER_NONE) || "''") + ")", J.ORDER_NONE];
  };
  J.forBlock["dkx_date"] = function (b) {
    return ["__date(" + JSON.stringify(b.getFieldValue("FMT") || "") + ")", J.ORDER_NONE];
  };
}

function blkCapGenericDefs(J) {
  const B = window.Blockly;
  const cmds = BLK_CAP.caps.filter((c) => c.kind === "sys");
  const cmdOptions = cmds.length
    ? cmds.map((c) => [c.title + "（" + c.cmd + "）", c.cmd])
    : [["（目录未加载，可手写命令）", ""]];
  B.defineBlocksWithJsonArray([
    {
      type: "dkx_api",
      message0: "调用接口 %1 %2 内容 %3",
      args0: [
        { type: "field_dropdown", name: "METHOD", options: [["GET", "GET"], ["POST", "POST"]] },
        { type: "input_value", name: "PATH" },
        { type: "input_value", name: "BODY" },
      ],
      output: "String", colour: "#4C97FF",
      tooltip: "GET/POST 本机接口；路径可包含 ?查询，内容写 JSON",
    },
    {
      type: "dkx_api_do",
      message0: "执行接口 %1 %2 内容 %3",
      args0: [
        { type: "field_dropdown", name: "METHOD", options: [["GET", "GET"], ["POST", "POST"]] },
        { type: "input_value", name: "PATH" },
        { type: "input_value", name: "BODY" },
      ],
      previousStatement: null, nextStatement: null,
      colour: "#4C97FF",
      tooltip: "GET/POST 本机接口，不返回内容",
    },
    {
      type: "dkx_sys",
      message0: "执行电脑命令 %1 参数 %2",
      args0: [
        { type: "field_dropdown", name: "CMD", options: cmdOptions },
        { type: "input_value", name: "ARGS" },
      ],
      output: "String", colour: "#FF5D8F",
      tooltip: "直接调用 core/desktop.py 的任意命令，参数写 JSON",
    },
    {
      type: "dkx_sys_do",
      message0: "执行电脑命令 %1 参数 %2（不返回）",
      args0: [
        { type: "field_dropdown", name: "CMD", options: cmdOptions },
        { type: "input_value", name: "ARGS" },
      ],
      previousStatement: null, nextStatement: null,
      colour: "#FF5D8F",
      tooltip: "直接调用 core/desktop.py 的任意命令，参数写 JSON",
    },
  ]);

  function apiCode(b, g, statement) {
    const method = b.getFieldValue("METHOD") || "GET";
    const path = g.valueToCode(b, "PATH", J.ORDER_NONE) || "''";
    const body = g.valueToCode(b, "BODY", J.ORDER_NONE) || "null";
    const call = "__api(" + JSON.stringify(method) + ", " + path + ", " + body + ")";
    return statement ? call + ";\n" : ["JSON.stringify(" + call + ")", J.ORDER_NONE];
  }
  J.forBlock["dkx_api"] = function (b, g) { return apiCode(b, g, false); };
  J.forBlock["dkx_api_do"] = function (b, g) { return apiCode(b, g, true); };

  function sysCode(b, g, statement) {
    const cmd = b.getFieldValue("CMD") || "";
    const args = g.valueToCode(b, "ARGS", J.ORDER_NONE) || "{}";
    const call = "__sys(" + JSON.stringify(cmd) + ", __jsonVal(" + args + ") || {})";
    return statement ? call + ";\n" : ["JSON.stringify(" + call + ")", J.ORDER_NONE];
  }
  J.forBlock["dkx_sys"] = function (b, g) { return sysCode(b, g, false); };
  J.forBlock["dkx_sys_do"] = function (b, g) { return sysCode(b, g, true); };

  BLK_DANGER.push("dkx_api", "dkx_api_do", "dkx_sys", "dkx_sys_do");
  BLK_DANGER_NAMES.dkx_api = "调用本机接口";
  BLK_DANGER_NAMES.dkx_api_do = "调用本机接口";
  BLK_DANGER_NAMES.dkx_sys = "执行电脑命令";
  BLK_DANGER_NAMES.dkx_sys_do = "执行电脑命令";
}

function blkCapArgDef(a, i) {
  if (a.type === "select") {
    const opts = a.options && a.options.length ? a.options : [["默认", String(a.default || "")]];
    return { type: "field_dropdown", name: "A" + i, options: opts };
  }
  if (a.type === "bool") {
    const on = a.default === true || a.default === "true";
    return {
      type: "field_dropdown", name: "A" + i,
      options: on ? [["是", "true"], ["否", "false"]] : [["否", "false"], ["是", "true"]],
    };
  }
  return { type: "input_value", name: "A" + i };
}

function blkCapShadow(a, i) {
  if (!a || (a.type !== "text" && a.type !== "number" && a.type !== "json")) return null;
  if (a.type === "number") {
    const n = Number(a.default);
    return { shadow: { type: "math_number", fields: { NUM: isFinite(n) ? n : 0 } } };
  }
  return { shadow: { type: "text", fields: { TEXT: String(a.default === undefined ? "" : a.default) } } };
}

function blkCapEntry(c) {
  const entry = { kind: "block", type: c.type };
  const inputs = {};
  c.args.forEach((a, i) => {
    const s = blkCapShadow(a, i);
    if (s) inputs["A" + i] = s;
  });
  if (Object.keys(inputs).length) entry.inputs = inputs;
  return entry;
}

function blkCapCode(c, b, g, J) {
  const vals = c.args.map((a, i) => {
    if (a.type === "select") return JSON.stringify(b.getFieldValue("A" + i) || "");
    if (a.type === "bool") return b.getFieldValue("A" + i) === "true" ? "true" : "false";
    const v = g.valueToCode(b, "A" + i, J.ORDER_NONE);
    if (v) return v;
    if (a.type === "number") {
      const n = Number(a.default);
      return String(isFinite(n) ? n : 0);
    }
    return JSON.stringify(String(a.default === undefined ? "" : a.default));
  });

  function fields(where) {
    const out = [];
    c.args.forEach((a, i) => {
      if (where && a.where !== where) return;
      if (!where && a.where) return;
      let v = vals[i];
      if (a.type === "json") v = "__jsonVal(" + v + ")";
      out.push(JSON.stringify(a.name) + ":" + v);
    });
    return "{" + out.join(", ") + "}";
  }

  if (c.kind === "sys") {
    let args = fields("");
    if (!c.args.length) args = "{}";
    const call = "__sys(" + JSON.stringify(c.cmd) + ", " + args + ")";
    if (c.result === "none") return call + ";\n";
    if (c.result === "json") return ["JSON.stringify(" + call + ")", J.ORDER_NONE];
    if (c.result === "bool") {
      return ["!!((" + call + ")." + (c.resultKey || "ok") + ")", J.ORDER_NONE];
    }
    return ["((" + call + ")." + (c.resultKey || "text") + " || '')", J.ORDER_NONE];
  }

  let pathExpr = JSON.stringify(c.path || "/");
  const pathFields = [];
  c.args.forEach((a, i) => {
    if (a.where === "path") pathFields.push(JSON.stringify(a.name) + ":" + vals[i]);
  });
  if (pathFields.length) pathExpr = "__path(" + pathExpr + ", {" + pathFields.join(", ") + "})";
  const queryFields = [];
  c.args.forEach((a, i) => {
    if (a.where === "query") queryFields.push(JSON.stringify(a.name) + ":" + vals[i]);
  });
  if (queryFields.length) pathExpr += " + __q({" + queryFields.join(", ") + "})";

  let bodyExpr = "null";
  if (c.method !== "GET" && c.method !== "HEAD") {
    if (c.rawBody) {
      const bodyArg = c.args.find((a) => a.where === "body") || c.args[0];
      const idx = bodyArg ? c.args.indexOf(bodyArg) : -1;
      bodyExpr = idx >= 0 ? "__jsonVal(" + vals[idx] + ")" : "{}";
    } else {
      const parts = [];
      if (c.fixedBody) {
        Object.keys(c.fixedBody).forEach((k) => {
          parts.push(JSON.stringify(k) + ":" + JSON.stringify(c.fixedBody[k]));
        });
      }
      c.args.forEach((a, i) => {
        if (a.where !== "body") return;
        let v = vals[i];
        if (a.type === "json") v = "__jsonVal(" + v + ")";
        parts.push(JSON.stringify(a.name) + ":" + v);
      });
      bodyExpr = "{" + parts.join(", ") + "}";
    }
  }

  const call = "__api(" + JSON.stringify(c.method) + ", " + pathExpr + ", " + bodyExpr + ")";
  if (c.result === "none") return call + ";\n";
  if (c.result === "json") return ["JSON.stringify(" + call + ")", J.ORDER_NONE];
  if (c.result === "bool") return ["!!((" + call + ")." + (c.resultKey || "ok") + ")", J.ORDER_NONE];
  return ["__fmt(" + call + ")", J.ORDER_NONE];
}

function blkCapDefs(B, J) {
  if (!window.Blockly || !BLK_CAP.caps) return;
  blkCapLocalDefs(J);
  blkCapGenericDefs(J);

  const defs = [];
  BLK_CAP.caps.forEach((c) => {
    const args0 = c.args.map((a, i) => blkCapArgDef(a, i));
    const labels = c.args.map((a, i) => a.label + " %" + (i + 1));
    const g = BLK_CAP.groups[c.group] || { name: "其他", colour: "#7C8CFF" };
    const d = {
      type: c.type,
      message0: c.title + (labels.length ? " " + labels.join(" ") : ""),
      args0,
      colour: g.colour,
      tooltip: c.title + (c.desc ? " · " + c.desc : "") + " · " + g.name,
    };
    if (c.result === "none") {
      d.previousStatement = null;
      d.nextStatement = null;
    } else if (c.result === "bool") {
      d.output = "Boolean";
    } else {
      d.output = "String";
    }
    if (c.args.length && c.args.length <= 2) d.inputsInline = true;
    defs.push(d);
    J.forBlock[c.type] = function (b, gen) { return blkCapCode(c, b, gen, J); };
    if (c.danger) {
      if (BLK_DANGER.indexOf(c.type) < 0) BLK_DANGER.push(c.type);
      BLK_DANGER_NAMES[c.type] = c.title;
    }
  });
  if (defs.length) B.defineBlocksWithJsonArray(defs);
}

function blkCapToolbox() {
  const contents = [
    {
      kind: "category", name: "流程", colour: "#4C97FF",
      contents: [
        { kind: "block", type: "controls_if" },
        { kind: "block", type: "controls_repeat_ext",
          inputs: { TIMES: { shadow: { type: "math_number", fields: { NUM: 10 } } } } },
        { kind: "block", type: "controls_whileUntil",
          inputs: { BOOL: { shadow: { type: "logic_boolean", fields: { BOOL: "TRUE" } } } } },
        { kind: "block", type: "controls_for", inputs: {
          FROM: { shadow: { type: "math_number", fields: { NUM: 1 } } },
          TO: { shadow: { type: "math_number", fields: { NUM: 10 } } },
          BY: { shadow: { type: "math_number", fields: { NUM: 1 } } },
        } },
        { kind: "block", type: "controls_flow_statements" },
      ],
    },
    {
      kind: "category", name: "逻辑", colour: "#4C97FF",
      contents: [
        { kind: "block", type: "logic_compare" },
        { kind: "block", type: "logic_operation" },
        { kind: "block", type: "logic_negate" },
        { kind: "block", type: "logic_boolean" },
      ],
    },
    {
      kind: "category", name: "数学", colour: "#59C059",
      contents: [
        { kind: "block", type: "math_number" },
        { kind: "block", type: "math_arithmetic" },
        { kind: "block", type: "math_single" },
        { kind: "block", type: "math_modulo" },
        { kind: "block", type: "math_round" },
        { kind: "block", type: "math_random_int" },
        { kind: "block", type: "math_number_property" },
      ],
    },
    {
      kind: "category", name: "文本", colour: "#FF8C1A",
      contents: [
        { kind: "block", type: "text" },
        { kind: "block", type: "text_join" },
        { kind: "block", type: "text_length" },
        { kind: "block", type: "text_changeCase" },
        { kind: "block", type: "text_trim" },
      ],
    },
    { kind: "category", name: "变量", colour: "#FF8C1A", custom: "VARIABLE" },
    { kind: "category", name: "函数", colour: "#995BA5", custom: "PROCEDURE" },
    {
      kind: "category", name: "基础", colour: "#7C8CFF",
      contents: [
        { kind: "block", type: "dkx_print", inputs: { TEXT: { shadow: { type: "text", fields: { TEXT: "" } } } } },
        { kind: "block", type: "dkx_toast", inputs: { TEXT: { shadow: { type: "text", fields: { TEXT: "" } } } } },
        { kind: "block", type: "dkx_now" },
        { kind: "block", type: "dkx_wait", inputs: { SEC: { shadow: { type: "math_number", fields: { NUM: 1 } } } } },
        { kind: "block", type: "dkx_json_get", inputs: {
          TEXT: { shadow: { type: "text", fields: { TEXT: "{\"name\":\"小明\"}" } } },
        } },
        { kind: "block", type: "dkx_re_find", inputs: {
          TEXT: { shadow: { type: "text", fields: { TEXT: "abc123" } } },
          PATTERN: { shadow: { type: "text", fields: { TEXT: "\\d+" } } },
        } },
        { kind: "block", type: "dkx_re_test", inputs: {
          TEXT: { shadow: { type: "text", fields: { TEXT: "abc123" } } },
          PATTERN: { shadow: { type: "text", fields: { TEXT: "\\d+" } } },
        } },
        { kind: "block", type: "dkx_re_replace", inputs: {
          TEXT: { shadow: { type: "text", fields: { TEXT: "a1b2" } } },
          PATTERN: { shadow: { type: "text", fields: { TEXT: "\\d" } } },
          REPL: { shadow: { type: "text", fields: { TEXT: "#" } } },
        } },
        { kind: "block", type: "dkx_b64e", inputs: { TEXT: { shadow: { type: "text", fields: { TEXT: "你好" } } } } },
        { kind: "block", type: "dkx_b64d", inputs: { TEXT: { shadow: { type: "text", fields: { TEXT: "5L2g5aW9" } } } } },
        { kind: "block", type: "dkx_url_e", inputs: { TEXT: { shadow: { type: "text", fields: { TEXT: "你好 a" } } } } },
        { kind: "block", type: "dkx_url_d", inputs: { TEXT: { shadow: { type: "text", fields: { TEXT: "%E4%BD%A0%E5%A5%BD" } } } } },
        { kind: "block", type: "dkx_sha256", inputs: { TEXT: { shadow: { type: "text", fields: { TEXT: "abc" } } } } },
        { kind: "block", type: "dkx_date" },
      ],
    },
  ];

  const groupOrder = BLK_CAP.catalog && Array.isArray(BLK_CAP.catalog.groups) ? BLK_CAP.catalog.groups : [];
  groupOrder.forEach((g) => {
    if (!g || !g.id) return;
    const entries = BLK_CAP.caps.filter((c) => c.group === g.id).map(blkCapEntry);
    if (!entries.length) return;
    contents.push({ kind: "category", name: g.name || g.id, colour: g.colour || "#7C8CFF", contents: entries });
  });

  contents.push({
    kind: "category", name: "事件", colour: "#FF8A3D",
    contents: [
      { kind: "block", type: "dk_when_hotkey" },
      { kind: "block", type: "dk_when_every" },
      { kind: "block", type: "dk_when_daily" },
      { kind: "block", type: "dk_when_window" },
      { kind: "block", type: "dk_when_file" },
      { kind: "block", type: "dk_event_value" },
      { kind: "block", type: "dk_event_type" },
    ],
  });
  contents.push({
    kind: "category", name: "插件", colour: "#7C5CFF",
    contents: [
      { kind: "block", type: "dk_on_button" },
      { kind: "block", type: "dk_on_start" },
      { kind: "block", type: "dk_input_value" },
      { kind: "block", type: "dk_store_get", inputs: {
        DEF: { shadow: { type: "text", fields: { TEXT: "" } } },
      } },
      { kind: "block", type: "dk_store_set", inputs: {
        VALUE: { shadow: { type: "text", fields: { TEXT: "" } } },
      } },
      { kind: "block", type: "dk_result", inputs: {
        TEXT: { shadow: { type: "text", fields: { TEXT: "结果" } } },
      } },
    ],
  });
  contents.push({
    kind: "category", name: "通用·任意接口", colour: "#4C97FF",
    contents: [
      { kind: "block", type: "dkx_api", inputs: {
        PATH: { shadow: { type: "text", fields: { TEXT: "/api/version" } } },
        BODY: { shadow: { type: "text", fields: { TEXT: "{}" } } },
      } },
      { kind: "block", type: "dkx_api_do", inputs: {
        PATH: { shadow: { type: "text", fields: { TEXT: "/api/state" } } },
        BODY: { shadow: { type: "text", fields: { TEXT: "{}" } } },
      } },
      { kind: "block", type: "dkx_sys", inputs: {
        ARGS: { shadow: { type: "text", fields: { TEXT: "{}" } } },
      } },
      { kind: "block", type: "dkx_sys_do", inputs: {
        ARGS: { shadow: { type: "text", fields: { TEXT: "{}" } } },
      } },
    ],
  });

  return { kind: "categoryToolbox", contents };
}
