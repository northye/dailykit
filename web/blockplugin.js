/* 积木插件页面运行时：读 ui.json / main.json，按钮在 Worker 里执行积木动作。 */
(function () {
  "use strict";

  var pid = "";
  try { pid = decodeURIComponent((location.pathname.split("/")[2] || "").trim()); } catch (e) { pid = ""; }
  var host = document.getElementById("dkp");
  var state = {
    ui: null, main: null, store: {}, running: false, worker: null,
    ack: false, failed: false, saveTimer: null, statusTimer: null,
    inputs: {}, buttons: {}, result: null, log: null, status: null, stop: null,
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function setStatus(text, isErr) {
    if (!state.status) return;
    state.status.textContent = String(text || "");
    state.status.className = "dkp-status" + (isErr ? " err" : "");
  }

  function flash(text, isErr) {
    setStatus(text, isErr);
    clearTimeout(state.statusTimer);
    state.statusTimer = setTimeout(function () {
      if (!state.running) setStatus(state.failed ? "" : "就绪");
    }, 2600);
  }

  function appendLog(text) {
    if (!state.log) return;
    var line = el("div", "", text);
    state.log.appendChild(line);
    while (state.log.children.length > 300) state.log.removeChild(state.log.firstChild);
    state.log.scrollTop = state.log.scrollHeight;
  }

  function setButtons(on) {
    Object.keys(state.buttons).forEach(function (k) { state.buttons[k].disabled = !on; });
    if (state.stop) state.stop.hidden = on;
  }

  function collectInputs() {
    var out = {};
    Object.keys(state.inputs).forEach(function (k) {
      out[k] = state.inputs[k].value;
    });
    return out;
  }

  function queueSave() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () {
      fetch("/api/plugins/blocks/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pid, data: state.store }),
      }).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
      }).catch(function () {
        flash("插件数据保存失败，请检查本地服务", true);
      });
    }, 400);
  }

  function render() {
    host.textContent = "";
    var card = el("div", "dkp-card");

    var head = el("div", "dkp-head");
    head.appendChild(el("div", "dkp-icon", state.ui.icon || "🧩"));
    var titles = el("div");
    titles.appendChild(el("h1", "", state.ui.title || "积木插件"));
    if (state.ui.subtitle) titles.appendChild(el("p", "dkp-sub", state.ui.subtitle));
    head.appendChild(titles);
    card.appendChild(head);

    state.inputs = {};
    var fields = el("div", "dkp-fields");
    (state.ui.inputs || []).forEach(function (x) {
      var lab = el("label", "dkp-field");
      lab.appendChild(el("span", "", x.label || x.key));
      var inp = el("input");
      inp.type = "text";
      inp.placeholder = x.placeholder || "";
      inp.autocomplete = "off";
      inp.dataset.key = x.key;
      lab.appendChild(inp);
      fields.appendChild(lab);
      state.inputs[x.key] = inp;
    });
    if (fields.children.length) card.appendChild(fields);

    var bar = el("div", "dkp-btns");
    state.buttons = {};
    (state.ui.buttons || []).forEach(function (b) {
      var btn = el("button", "dkp-btn" + (b.primary ? " primary" : ""), b.label || b.key);
      btn.type = "button";
      btn.onclick = function () { runButton(b.key); };
      bar.appendChild(btn);
      state.buttons[b.key] = btn;
    });
    state.stop = el("button", "dkp-btn stop", "■ 停止");
    state.stop.type = "button";
    state.stop.hidden = true;
    state.stop.onclick = stop;
    bar.appendChild(state.stop);
    if (bar.children.length > 1) card.appendChild(bar);

    state.status = el("div", "dkp-status", "就绪");
    card.appendChild(state.status);

    state.result = el("div", "dkp-result");
    card.appendChild(state.result);

    if (state.ui.log) {
      state.log = el("div", "dkp-log");
      card.appendChild(state.log);
    }

    card.appendChild(el("div", "dkp-foot", "由积木插件生成 · 关闭这个页面后停止运行"));
    host.appendChild(card);
    setStatus("就绪");
  }

  function runButton(key) {
    var action = state.main && state.main.actions && state.main.actions[key];
    var label = "";
    (state.ui.buttons || []).forEach(function (b) { if (b.key === key) label = b.label || b.key; });
    if (!action) {
      flash("这个按钮还没有接积木", true);
      return;
    }
    run(key, label, action);
  }

  function run(key, label, action) {
    if (state.running) return;
    if (state.ui.danger && !state.ack) {
      if (!confirm("这个插件包含会操作电脑的积木（鼠标键盘、文件、命令等）。\n" +
        "只运行你信任的插件，确定继续？")) return;
      state.ack = true;
    }
    state.running = true;
    state.failed = false;
    setButtons(false);
    setStatus("运行中…");
    state.result.textContent = "";
    if (state.log) state.log.textContent = "";

    var payload = {
      store: JSON.parse(JSON.stringify(state.store || {})),
      inputs: collectInputs(),
      event: { type: key === "__start" ? "start" : "button", key: key, value: label || "" },
    };
    var prelude = [
      "var __dk_payload = " + JSON.stringify(payload) + ";",
      "var __dk_store = __dk_payload.store || {};",
      "var __dk_inputs = __dk_payload.inputs || {};",
      "var __dk_event = __dk_payload.event || {};",
      "function __dk_input(k){ var v=__dk_inputs[String(k)]; return v===undefined||v===null?'':String(v); }",
      "function __dk_storeGet(k,d){ var v=__dk_store[String(k)]; return (v===undefined||v===null)?__fmt(d):__fmt(v); }",
      "function __dk_storeSet(k,v){ __dk_store[String(k)]=v; }",
      "function __dk_result(v){ postMessage({t:'result', v:__fmt(v)}); }",
    ].join("\n");
    var code = prelude + "\n" + action.code + "\n" + action.name + "();\n" +
      "postMessage({t:'store', v:__dk_store});";

    var url = "";
    try {
      url = URL.createObjectURL(new Blob([dkWorkerSource(code)], { type: "text/javascript" }));
      state.worker = new Worker(url);
    } catch (e) {
      if (url) URL.revokeObjectURL(url);
      state.running = false;
      setButtons(true);
      flash("无法启动沙箱：" + e.message, true);
      return;
    }
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    state.worker.onmessage = function (ev) {
      var d = ev.data || {};
      if (d.t === "log") appendLog(d.v);
      else if (d.t === "toast") flash(d.v, false);
      else if (d.t === "result") state.result.textContent = d.v;
      else if (d.t === "store") {
        if (d.v && typeof d.v === "object") {
          state.store = d.v;
          queueSave();
        }
      } else if (d.t === "err") {
        state.failed = true;
        appendLog("✖ " + d.v);
        setStatus("出错：" + d.v, true);
      } else if (d.t === "done") {
        finish();
      }
    };
    state.worker.onerror = function (e) {
      state.failed = true;
      setStatus("出错：" + (e.message || "运行失败"), true);
      finish();
    };
  }

  function finish() {
    if (state.worker) {
      try { state.worker.terminate(); } catch (e) { /* 忽略 */ }
      state.worker = null;
    }
    state.running = false;
    setButtons(true);
    if (!state.failed) {
      var t = new Date();
      function p(n) { return (n < 10 ? "0" : "") + n; }
      setStatus("完成 · " + p(t.getHours()) + ":" + p(t.getMinutes()) + ":" + p(t.getSeconds()), false);
    }
  }

  function stop() {
    if (!state.running) return;
    state.failed = true;
    if (state.worker) {
      try { state.worker.terminate(); } catch (e) { /* 忽略 */ }
      state.worker = null;
    }
    state.running = false;
    setButtons(true);
    setStatus("已停止", true);
  }

  async function boot() {
    if (!pid) {
      host.textContent = "";
      host.appendChild(el("div", "dkp-card dkp-empty", "插件地址不正确"));
      return;
    }
    try {
      var rs = await Promise.all([
        fetch("./ui.json", { cache: "no-store" }),
        fetch("./main.json", { cache: "no-store" }),
        fetch("/api/plugins/blocks/data?id=" + encodeURIComponent(pid), { cache: "no-store" }),
      ]);
      if (!rs[0].ok || !rs[1].ok) throw new Error("插件文件不完整");
      state.ui = await rs[0].json();
      state.main = await rs[1].json();
      if (rs[2].ok) {
        var sj = await rs[2].json();
        state.store = (sj && sj.data && typeof sj.data === "object") ? sj.data : {};
      }
    } catch (e) {
      host.textContent = "";
      host.appendChild(el("div", "dkp-card dkp-empty", "插件加载失败：" + e.message));
      return;
    }
    render();
    if (state.ui.start && state.main && state.main.start) {
      setTimeout(function () { run("__start", "", state.main.start); }, 30);
    }
  }

  boot();
})();
