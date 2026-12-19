# -*- coding: utf-8 -*-
"""插件系统：data/plugins/<id>/ 下的一个文件夹就是一个插件。

最小结构：
    plugin.json     清单（必填）
    plugin.py       后端入口（可选），需要提供 register(api)
    ui.html         前端页面（可选），会出现在侧边栏
    data/           插件自己的可写目录（首次调用 api.data_dir() 时创建）

plugin.json:
    {
      "id": "hello",          必填，字母/数字/_/-，1-40 位
      "name": "问候示例",       必填
      "version": "1.0.0",
      "description": "一句话说明",
      "author": "作者",
      "icon": "🧩",
      "main": "plugin.py",     可选，后端入口
      "ui": "ui.html",         可选，前端页面
      "nav": true              可选，是否在侧栏显示
    }

后端 register(api) 里可以：
    api.route("GET", "/hello", fn)   # 实际地址 /api/plugin/<id>/hello
    api.data_dir()                   # 插件自己的可写目录
    api.log("...")                   # 输出到服务端控制台
处理函数收到一个 dict（查询参数 + POST 的 JSON 合并），返回 dict 即可。
"""
import importlib.util
import html
import json
import os
import re
import shutil
import sys
import tempfile
import threading
import time
import traceback
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
PLUGINS_DIR = os.path.join(DATA, "plugins")
STATE_FILE = os.path.join(PLUGINS_DIR, ".state.json")

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
MAX_ZIP = 50 * 1024 * 1024
MAX_UNZIP = 120 * 1024 * 1024
MAX_FILES = 2000
MANIFEST_MAX = 256 * 1024
SKIP_NAMES = {"__MACOSX", "__pycache__"}
BLOCKS_MAX_XML = 4 * 1024 * 1024
BLOCKS_MAX_JSON = 2 * 1024 * 1024
BLOCKS_STORE_MAX = 256 * 1024
BLOCKS_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
BLOCKS_FN_RE = re.compile(r"^[A-Za-z_$][A-Za-z0-9_$]*$")

_lock = threading.RLock()
_routes = {}   # id -> {(METHOD, "/path"): fn}
_errors = {}   # id -> 最近一次加载错误


class PluginError(Exception):
    def __init__(self, msg, code=400):
        Exception.__init__(self, msg)
        self.code = code


# --------------------------------------------------------------------- 基础
def dir_path():
    os.makedirs(PLUGINS_DIR, exist_ok=True)
    return PLUGINS_DIR


def _dir(pid):
    pid = str(pid or "")
    if not ID_RE.match(pid):
        raise PluginError("插件 id 不合法")
    return os.path.join(dir_path(), pid)


def _join(base, rel):
    """把相对路径安全地拼到 base 下，越界返回 None。"""
    n = _norm_rel(rel)
    if not n:
        return None
    p = os.path.abspath(os.path.join(base, *n.split("/")))
    b = os.path.abspath(base)
    if p != b and not p.startswith(b + os.sep):
        return None
    return p


def _norm_rel(rel):
    s = str(rel or "").replace("\\", "/").strip()
    while s.startswith("./"):
        s = s[2:]
    s = s.lstrip("/")
    if not s:
        return ""
    if ".." in s.split("/") or re.match(r"^[A-Za-z]:", s):
        return None
    return s


# --------------------------------------------------------------------- 清单
def _manifest(d):
    mp = os.path.join(d, "plugin.json")
    if not os.path.isfile(mp):
        raise PluginError("缺少 plugin.json")
    if os.path.getsize(mp) > MANIFEST_MAX:
        raise PluginError("plugin.json 超过 256 KB")
    try:
        with open(mp, "r", encoding="utf-8") as f:
            raw = json.load(f)
    except Exception as e:
        raise PluginError("plugin.json 不是合法的 JSON：%s" % e)
    if not isinstance(raw, dict):
        raise PluginError("plugin.json 必须是一个对象")
    pid = str(raw.get("id") or "").strip()
    if not ID_RE.match(pid):
        raise PluginError("id 只能包含字母、数字、- 和 _，长度 1-40")
    main = _norm_rel(raw.get("main"))
    ui = _norm_rel(raw.get("ui"))
    blocks = _norm_rel(raw.get("blocks"))
    if raw.get("main") and main is None:
        raise PluginError("main 路径不合法")
    if raw.get("ui") and ui is None:
        raise PluginError("ui 路径不合法")
    if raw.get("blocks") and blocks is None:
        raise PluginError("blocks 路径不合法")
    return {
        "id": pid,
        "name": str(raw.get("name") or pid).strip()[:40],
        "version": str(raw.get("version") or "0.0.0")[:20],
        "description": str(raw.get("description") or "")[:200],
        "author": str(raw.get("author") or "")[:40],
        "icon": str(raw.get("icon") or "🧩")[:8],
        "main": main or "",
        "ui": ui or "",
        "blocks": blocks or "",
        "nav": bool(raw.get("nav", True)),
    }


# --------------------------------------------------------------------- 启停状态
def _read_state():
    try:
        with open(STATE_FILE, "r", encoding="utf-8") as f:
            st = json.load(f)
        return st if isinstance(st, dict) else {}
    except Exception:
        return {}


def _write_state(st):
    os.makedirs(PLUGINS_DIR, exist_ok=True)
    tmp = STATE_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=2)
    os.replace(tmp, STATE_FILE)


def is_enabled(pid):
    st = _read_state().get("enabled") or {}
    return bool(st.get(pid, True))


def _set_enabled(pid, on):
    st = _read_state()
    st.setdefault("enabled", {})[pid] = bool(on)
    _write_state(st)


# --------------------------------------------------------------------- 加载
def _modname(pid):
    return "dailykit_plugin_" + re.sub(r"[^A-Za-z0-9_]", "_", pid)


class PluginAPI(object):
    """传给插件 register(api) 的接口对象。"""

    def __init__(self, pid):
        self.id = pid
        self.version = "1.0"
        self.root = _dir(pid)

    def route(self, method, path, fn):
        m = str(method or "GET").upper()
        p = "/" + str(path or "").strip("/")
        if not callable(fn):
            raise PluginError("route 的处理函数不可调用")
        with _lock:
            _routes.setdefault(self.id, {})[(m, p)] = fn

    def data_dir(self):
        d = os.path.join(self.root, "data")
        os.makedirs(d, exist_ok=True)
        return d

    def plugin_dir(self):
        return self.root

    def log(self, *args):
        try:
            print("[插件:%s] %s" % (self.id, " ".join(str(a) for a in args)), flush=True)
        except Exception:
            pass


def unload(pid):
    with _lock:
        _routes.pop(pid, None)
        sys.modules.pop(_modname(pid), None)


def load(pid):
    """加载单个插件；失败时记录错误并返回 False。"""
    unload(pid)
    _errors.pop(pid, None)
    try:
        d = _dir(pid)
        man = _manifest(d)
        if not man["main"]:
            return True
        path = _join(d, man["main"])
        if not path or not os.path.isfile(path):
            raise PluginError("找不到后端入口：%s" % man["main"])
        name = _modname(pid)
        spec = importlib.util.spec_from_file_location(name, path)
        if spec is None or spec.loader is None:
            raise PluginError("无法加载 %s" % man["main"])
        mod = importlib.util.module_from_spec(spec)
        sys.modules[name] = mod
        spec.loader.exec_module(mod)
        reg = getattr(mod, "register", None)
        if not callable(reg):
            raise PluginError("plugin.py 需要提供 register(api) 函数")
        reg(PluginAPI(pid))
        return True
    except Exception as e:
        unload(pid)
        _errors[pid] = str(e)
        return False


def load_all():
    """加载所有已启用的插件，返回 (成功数量, 错误字典)。"""
    count, errs = 0, {}
    for p in list_plugins():
        if p.get("broken") or not p.get("enabled"):
            unload(p.get("id") or "")
            continue
        if load(p["id"]):
            count += 1
        else:
            errs[p["id"]] = _errors.get(p["id"]) or "加载失败"
    return count, errs


def unload_all():
    with _lock:
        _routes.clear()
        for name in [n for n in list(sys.modules) if n.startswith("dailykit_plugin_")]:
            sys.modules.pop(name, None)


# --------------------------------------------------------------------- 列表
def list_plugins():
    dir_path()
    out = []
    for name in sorted(os.listdir(PLUGINS_DIR)):
        d = os.path.join(PLUGINS_DIR, name)
        if not os.path.isdir(d) or name.startswith(".") or ".old-" in name:
            continue
        try:
            man = _manifest(d)
        except Exception as e:
            out.append({
                "id": name, "name": name, "version": "-", "description": "这个文件夹不是有效插件",
                "author": "", "icon": "⚠", "hasMain": False, "hasUi": False, "nav": False,
                "hasBlocks": False, "enabled": False, "broken": True, "error": str(e), "dir": d,
            })
            continue
        pid = man["id"]
        out.append({
            "id": pid, "name": man["name"], "version": man["version"],
            "description": man["description"], "author": man["author"], "icon": man["icon"],
            "hasMain": bool(man["main"]), "hasUi": bool(man["ui"]), "ui": man["ui"],
            "hasBlocks": bool(man["blocks"]), "blocks": man["blocks"],
            "nav": man["nav"], "enabled": is_enabled(pid), "broken": False,
            "error": _errors.get(pid, ""), "dir": d,
        })
    return out


# --------------------------------------------------------------------- 安装 / 卸载
def _write_zip_into(z, prefix, dest, infos, names):
    total = 0
    for info, n in zip(infos, names):
        if not n or n.endswith("/"):
            continue
        if n.startswith("/") or re.match(r"^[A-Za-z]:", n) or ".." in n.split("/"):
            raise PluginError("插件包里包含不安全的路径：%s" % n)
        if not n.startswith(prefix):
            continue
        rel = n[len(prefix):]
        if not rel:
            continue
        parts = [p for p in rel.split("/") if p]
        if not parts or parts[0] in SKIP_NAMES or "__pycache__" in parts:
            continue
        total += info.file_size
        if total > MAX_UNZIP:
            raise PluginError("解压后超过 120 MB")
        out = os.path.join(dest, *parts)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with z.open(info) as src, open(out, "wb") as dst:
            shutil.copyfileobj(src, dst)


def install_zip(zip_path):
    """安装一个插件 zip，返回 {"ok": True, "id": ..., "name": ...}。"""
    with _lock:
        if not os.path.isfile(zip_path):
            raise PluginError("插件包不存在")
        if os.path.getsize(zip_path) > MAX_ZIP:
            raise PluginError("插件包超过 50 MB")
        dir_path()
        tmpdir = tempfile.mkdtemp(prefix=".inst-", dir=PLUGINS_DIR)
        try:
            try:
                z = zipfile.ZipFile(zip_path)
            except zipfile.BadZipFile:
                raise PluginError("不是有效的 zip 文件")
            with z:
                infos = z.infolist()
                if len(infos) > MAX_FILES:
                    raise PluginError("文件数量超过 %d 个" % MAX_FILES)
                names = [i.filename.replace("\\", "/") for i in infos]
                prefix = ""
                if "plugin.json" not in names:
                    cands = [n[:-len("plugin.json")] for n in names
                             if n.count("/") == 1 and n.endswith("/plugin.json")
                             and not n.startswith("__MACOSX")]
                    if len(cands) != 1:
                        raise PluginError("找不到 plugin.json（应放在压缩包根目录，或只有一个顶层文件夹时放在该文件夹里）")
                    prefix = cands[0]
                _write_zip_into(z, prefix, tmpdir, infos, names)

            man = _manifest(tmpdir)
            pid = man["id"]
            target = _dir(pid)
            backup = None
            if os.path.isdir(target):
                backup = "%s.old-%d" % (target, int(time.time()))
                try:
                    os.replace(target, backup)
                except OSError as e:
                    raise PluginError("旧版本插件正在被占用，请重启程序后再试：%s" % e)
            try:
                os.replace(tmpdir, target)
            except OSError as e:
                if backup and not os.path.isdir(target):
                    try:
                        os.replace(backup, target)
                    except OSError:
                        pass
                raise PluginError("写入插件目录失败：%s" % e)
            # 升级 zip 时保留插件自己的数据目录（新包里自带 data 则以新包为准）
            if backup:
                old_data = os.path.join(backup, "data")
                new_data = os.path.join(target, "data")
                if os.path.isdir(old_data) and not os.path.isdir(new_data):
                    try:
                        shutil.copytree(old_data, new_data)
                    except OSError:
                        pass
            if backup:
                shutil.rmtree(backup, ignore_errors=True)

            _set_enabled(pid, True)
            ok = load(pid)
            return {"ok": True, "id": pid, "name": man["name"], "version": man["version"],
                    "error": "" if ok else (_errors.get(pid) or "后端加载失败")}
        finally:
            if os.path.isdir(tmpdir):
                shutil.rmtree(tmpdir, ignore_errors=True)


def remove(pid):
    with _lock:
        d = _dir(pid)
        if not os.path.isdir(d):
            raise PluginError("插件不存在", 404)
        unload(pid)
        _errors.pop(pid, None)
        shutil.rmtree(d, ignore_errors=True)
        st = _read_state()
        (st.get("enabled") or {}).pop(pid, None)
        try:
            _write_state(st)
        except OSError:
            pass
        return True


def set_enabled(pid, on):
    with _lock:
        d = _dir(pid)
        if not os.path.isdir(d):
            raise PluginError("插件不存在", 404)
        _set_enabled(pid, on)
        if on:
            ok = load(pid)
            return "" if ok else (_errors.get(pid) or "加载失败")
        unload(pid)
        return ""


def reload_all():
    unload_all()
    return load_all()


# --------------------------------------------------------------------- 调用 / 静态文件
def dispatch(pid, method, path, params):
    if not ID_RE.match(str(pid or "")):
        raise PluginError("插件 id 不合法", 404)
    if not os.path.isdir(_dir(pid)):
        raise PluginError("插件不存在", 404)
    if not is_enabled(pid):
        raise PluginError("插件未启用", 403)
    key = (str(method or "GET").upper(), "/" + str(path or "").strip("/"))
    with _lock:
        fn = (_routes.get(pid) or {}).get(key)
    if not fn:
        raise PluginError("插件接口不存在：%s %s" % key, 404)
    try:
        r = fn(params or {})
    except PluginError:
        raise
    except Exception as e:
        traceback.print_exc()
        raise PluginError("插件执行出错：%s" % e, 500)
    if r is None:
        return {}
    if isinstance(r, dict):
        return r
    return {"ok": True, "result": r}


def static_path(pid, rel):
    """返回插件目录内某个静态文件的绝对路径，越界或未启用返回 None。"""
    if not ID_RE.match(str(pid or "")):
        return None
    d = _dir(pid)
    if not os.path.isdir(d) or not is_enabled(pid):
        return None
    try:
        man = _manifest(d)
    except Exception:
        return None
    n = _norm_rel(rel) if rel else man.get("ui") or "ui.html"
    if not n:
        return None
    p = _join(d, n)
    if not p or not os.path.isfile(p):
        return None
    return p


# --------------------------------------------------------------------- 积木插件
_BLOCK_UI_HTML = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>__DK_TITLE__</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { margin: 0; min-height: 100%; }
  body { padding: 22px; font: 14px/1.6 "Microsoft YaHei", system-ui, sans-serif;
         color: #e8ecf5; background: transparent; }
  .dkp { max-width: 760px; margin: 0 auto; }
  .dkp-card { padding: 24px; border-radius: 16px; background: rgba(255,255,255,.055);
              border: 1px solid rgba(255,255,255,.10); }
  .dkp-head { display: flex; gap: 12px; align-items: flex-start; }
  .dkp-icon { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;
              border-radius: 12px; background: rgba(255,255,255,.07); font-size: 22px; flex: 0 0 44px; }
  .dkp h1 { margin: 0; font-size: 20px; line-height: 1.35; }
  .dkp-sub { margin: 4px 0 0; color: #98a2b6; font-size: 12px; line-height: 1.6; }
  .dkp-fields { margin-top: 18px; }
  .dkp-field { display: block; margin: 10px 0; }
  .dkp-field span { display: block; margin-bottom: 5px; color: #aeb8c9; font-size: 12px; }
  .dkp-field input { width: 100%; padding: 10px 12px; border-radius: 10px; outline: none;
                     border: 1px solid rgba(255,255,255,.16); background: rgba(0,0,0,.25);
                     color: inherit; font: inherit; }
  .dkp-field input:focus { border-color: #7c8cff; }
  .dkp-btns { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 18px; }
  .dkp-btn { padding: 10px 18px; border: 0; border-radius: 10px; cursor: pointer;
             background: rgba(255,255,255,.10); color: #e8ecf5; font: inherit; font-weight: 600; }
  .dkp-btn.primary { background: #7c8cff; color: #0b0d12; }
  .dkp-btn:disabled { opacity: .45; cursor: default; }
  .dkp-btn.stop { background: rgba(255,120,140,.16); color: #ff9aa8; }
  .dkp-status { margin-top: 12px; min-height: 20px; color: #98a2b6; font-size: 12px; white-space: pre-wrap; }
  .dkp-status.err { color: #ff9aa8; }
  .dkp-result { margin-top: 14px; padding: 12px 14px; min-height: 22px; border-radius: 10px;
                background: rgba(0,0,0,.22); color: #9fe3b8; white-space: pre-wrap; word-break: break-word; }
  .dkp-result:empty { display: none; }
  .dkp-log { margin-top: 12px; max-height: 220px; overflow: auto; padding: 10px 12px;
             border-radius: 10px; background: rgba(0,0,0,.22); color: #b9c4d6;
             font: 12px/1.65 Consolas, monospace; white-space: pre-wrap; word-break: break-word; }
  .dkp-empty { margin-top: 14px; color: #8a93a6; font-size: 12px; }
  .dkp-foot { margin-top: 16px; color: #6f7890; font-size: 11px; }
</style>
</head>
<body>
<div id="dkp" class="dkp"><div class="dkp-card"><div class="dkp-status">加载中…</div></div></div>
<script src="/web/blockworker.js"></script>
<script src="/web/blockplugin.js"></script>
</body>
</html>
"""


def _clean_page_items(raw, kind):
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise PluginError("%s列表格式不对" % kind)
    if len(raw) > 20:
        raise PluginError("%s最多 20 个" % kind)
    out, seen = [], set()
    for x in raw:
        if not isinstance(x, dict):
            raise PluginError("%s格式不对" % kind)
        key = str(x.get("key") or "").strip()
        if not BLOCKS_KEY_RE.match(key):
            raise PluginError("%s的键名只能包含字母、数字、- 和 _，长度 1-40" % kind)
        if key in seen:
            raise PluginError("%s键名重复：%s" % (kind, key))
        seen.add(key)
        label = str(x.get("label") or key).strip()[:80] or key
        item = {"key": key, "label": label}
        if kind == "输入框":
            item["placeholder"] = str(x.get("placeholder") or "").strip()[:100]
        else:
            item["primary"] = bool(x.get("primary"))
        out.append(item)
    return out


def _clean_action(raw):
    if not isinstance(raw, dict):
        raise PluginError("动作格式不对")
    name = str(raw.get("name") or "").strip()
    code = raw.get("code")
    if not BLOCKS_FN_RE.match(name):
        raise PluginError("动作函数名不合法")
    if not isinstance(code, str) or not code.strip():
        raise PluginError("动作代码为空")
    if len(code) > BLOCKS_MAX_JSON:
        raise PluginError("动作代码过大")
    return {"name": name, "code": code}


def _write_text(path, text):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="") as f:
        f.write(text)
    os.replace(tmp, path)


def save_blocks_plugin(payload):
    """保存 / 更新一个积木插件。只写插件文件，保留已有的 data/ 目录。"""
    if not isinstance(payload, dict):
        raise PluginError("内容格式不对")
    pid = str(payload.get("id") or "").strip()
    if not ID_RE.match(pid):
        raise PluginError("插件 ID 只能包含字母、数字、- 和 _，长度 1-40")
    name = str(payload.get("name") or "").strip()[:40]
    if not name:
        raise PluginError("插件名不能为空")
    page = payload.get("page")
    if not isinstance(page, dict):
        raise PluginError("页面配置格式不对")
    inputs = _clean_page_items(page.get("inputs"), "输入框")
    buttons = _clean_page_items(page.get("buttons"), "按钮")
    if not buttons:
        raise PluginError("至少需要一个按钮")
    if not any(b.get("primary") for b in buttons):
        buttons[0]["primary"] = True
    xml = payload.get("xml")
    if not isinstance(xml, str) or not xml.strip():
        raise PluginError("积木工程为空")
    if len(xml) > BLOCKS_MAX_XML:
        raise PluginError("积木工程超过 4 MB")
    actions_raw = payload.get("actions") or {}
    if not isinstance(actions_raw, dict):
        raise PluginError("动作列表格式不对")
    if len(actions_raw) > 20:
        raise PluginError("按钮动作最多 20 个")
    actions, total = {}, 0
    for key, item in actions_raw.items():
        if not BLOCKS_KEY_RE.match(str(key)):
            raise PluginError("动作键名不合法")
        clean = _clean_action(item)
        total += len(clean["code"])
        if total > BLOCKS_MAX_JSON:
            raise PluginError("动作代码超过 2 MB")
        actions[str(key)] = clean
    start = payload.get("start")
    if start is not None:
        start = _clean_action(start)
        total += len(start["code"])
        if total > BLOCKS_MAX_JSON:
            raise PluginError("动作代码超过 2 MB")
    ui = {
        "title": str(page.get("title") or name).strip()[:60] or name,
        "subtitle": str(page.get("subtitle") or "").strip()[:200],
        "icon": str(payload.get("icon") or "🧩").strip()[:8] or "🧩",
        "inputs": inputs,
        "buttons": buttons,
        "danger": bool(payload.get("danger")),
        "log": True,
        "start": bool(start),
    }
    target = _dir(pid)
    existed = os.path.isdir(target)
    if existed:
        try:
            old = _manifest(target)
        except Exception as e:
            raise PluginError("同名插件目录不是有效插件：%s" % e)
        if not old["blocks"]:
            raise PluginError("同名插件不是积木插件，请换一个 ID")
    os.makedirs(target, exist_ok=True)
    manifest = {
        "id": pid,
        "name": name,
        "version": str(payload.get("version") or "1.0.0").strip()[:20] or "1.0.0",
        "description": str(payload.get("description") or "").strip()[:200],
        "author": "积木插件",
        "icon": str(payload.get("icon") or "🧩").strip()[:8] or "🧩",
        "ui": "ui.html",
        "blocks": "blocks.xml",
        "nav": True,
    }
    try:
        _write_text(os.path.join(target, "plugin.json"),
                    json.dumps(manifest, ensure_ascii=False, indent=2))
        _write_text(os.path.join(target, "ui.html"),
                    _BLOCK_UI_HTML.replace("__DK_TITLE__", html.escape(name)))
        _write_text(os.path.join(target, "ui.json"), json.dumps(ui, ensure_ascii=False, indent=2))
        _write_text(os.path.join(target, "main.json"),
                    json.dumps({"actions": actions, "start": start}, ensure_ascii=False))
        _write_text(os.path.join(target, "blocks.xml"), xml)
    except OSError as e:
        raise PluginError("写入插件失败：%s" % e)
    if not existed:
        _set_enabled(pid, True)
    ok = load(pid)
    return {"id": pid, "name": name, "updated": existed,
            "error": "" if ok else (_errors.get(pid) or "加载失败")}


def read_blocks_plugin(pid):
    d = _dir(pid)
    man = _manifest(d)
    if not man["blocks"]:
        raise PluginError("这不是积木插件", 404)
    try:
        with open(os.path.join(d, man["blocks"]), "r", encoding="utf-8") as f:
            xml = f.read()
    except Exception as e:
        raise PluginError("读取积木工程失败：%s" % e)
    page = {}
    try:
        with open(os.path.join(d, "ui.json"), "r", encoding="utf-8") as f:
            page = json.load(f)
    except Exception:
        page = {}
    return {"manifest": man, "page": page if isinstance(page, dict) else {}, "xml": xml}


def _blocks_store_path(pid):
    return os.path.join(_dir(pid), "data", "store.json")


def blocks_data(pid):
    d = _dir(pid)
    man = _manifest(d)
    if not man["blocks"]:
        raise PluginError("这不是积木插件", 404)
    try:
        with open(_blocks_store_path(pid), "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_blocks_data(pid, data):
    d = _dir(pid)
    man = _manifest(d)
    if not man["blocks"]:
        raise PluginError("这不是积木插件", 404)
    if not isinstance(data, dict):
        raise PluginError("数据必须是一个对象")
    raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
    if len(raw) > BLOCKS_STORE_MAX:
        raise PluginError("插件数据超过 256 KB")
    path = _blocks_store_path(pid)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(raw)
    os.replace(tmp, path)
    return True


# --------------------------------------------------------------------- 示例插件
_SAMPLE_MANIFEST = {
    "id": "hello",
    "name": "问候示例",
    "version": "1.0.0",
    "description": "演示插件：前端页面 + 后端接口，输入名字返回一句问候。",
    "author": "DailyKit",
    "icon": "🧩",
    "main": "plugin.py",
    "ui": "ui.html",
    "nav": True,
}

_SAMPLE_PY = '''# -*- coding: utf-8 -*-
"""示例插件后端。接口地址统一是 /api/plugin/<插件id>/..."""
import time


def register(api):
    api.route("GET", "/greet", greet)
    api.route("POST", "/echo", echo)


def greet(params):
    name = str(params.get("name") or "世界").strip()[:40] or "世界"
    return {"ok": True, "text": "你好，%s！这句话来自插件后端。" % name,
            "time": time.strftime("%H:%M:%S")}


def echo(params):
    return {"ok": True, "youSaid": params.get("body") or params}
'''

_SAMPLE_HTML = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>问候示例</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 26px; font: 14px/1.6 "Microsoft YaHei", system-ui, sans-serif;
         color: #e8ecf5; background: transparent; }
  .box { max-width: 560px; margin: 0 auto; padding: 22px; border-radius: 16px;
         background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); }
  h1 { margin: 0 0 6px; font-size: 18px; }
  p.sub { margin: 0 0 18px; color: #98a2b6; font-size: 12px; }
  .row { display: flex; gap: 8px; }
  input { flex: 1; padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,.16);
          background: rgba(0,0,0,.25); color: inherit; font: inherit; outline: none; }
  input:focus { border-color: #7c8cff; }
  button { padding: 10px 16px; border: 0; border-radius: 10px; cursor: pointer;
           background: #7c8cff; color: #0b0d12; font-weight: 600; font: inherit; }
  button:active { transform: translateY(1px); }
  #out { margin-top: 16px; min-height: 22px; color: #9fe3b8; }
  .tip { margin-top: 18px; color: #7c869c; font-size: 12px; line-height: 1.7; }
  code { background: rgba(255,255,255,.08); padding: 1px 5px; border-radius: 5px; }
</style>
</head>
<body>
  <div class="box">
    <h1>🧩 问候示例</h1>
    <p class="sub">这个页面是插件自己的 ui.html，对话框的数据由插件后端提供。</p>
    <div class="row">
      <input id="name" placeholder="输入一个名字" autocomplete="off">
      <button id="go">打个招呼</button>
    </div>
    <div id="out"></div>
    <div class="tip">
      插件 id 从地址里取：<code>location.pathname.split("/")[2]</code><br>
      请求地址形如 <code>/api/plugin/hello/greet?name=…</code>
    </div>
  </div>
  <script>
    const pid = location.pathname.split("/")[2] || "hello";
    const out = document.getElementById("out");
    async function run() {
      const name = document.getElementById("name").value.trim() || "世界";
      out.textContent = "请求中…";
      try {
        const r = await fetch("/api/plugin/" + pid + "/greet?name=" + encodeURIComponent(name));
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
        out.textContent = j.text + "（" + j.time + "）";
      } catch (e) {
        out.textContent = "出错了：" + e.message;
        out.style.color = "#ff8f9f";
      }
    }
    document.getElementById("go").onclick = run;
    document.getElementById("name").addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  </script>
</body>
</html>
"""


def install_sample():
    """安装内置示例插件（可重复安装，覆盖旧版本）。"""
    tmp = tempfile.mkdtemp(prefix="dailykit-sample-")
    try:
        zpath = os.path.join(tmp, "hello.zip")
        with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("plugin.json", json.dumps(_SAMPLE_MANIFEST, ensure_ascii=False, indent=2))
            z.writestr("plugin.py", _SAMPLE_PY)
            z.writestr("ui.html", _SAMPLE_HTML)
        return install_zip(zpath)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def read_manifest(pid):
    """给接口用的清单读取（失败抛 PluginError）。"""
    return _manifest(_dir(pid))
