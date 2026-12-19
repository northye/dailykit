# -*- coding: utf-8 -*-
"""积木事件触发：全局热键 / 定时 / 窗口出现 / 文件变化（仅 Windows）。

页面通过 /api/blocks/watch 注册触发器后轮询取事件，命中后自己在沙箱里跑积木。
超过 POLL_STALE 秒没人来取，就视为页面已关闭并自动解除（含热键注销）。
后台标签页的定时器可能被浏览器降到每分钟一次，所以这里的超时留得比较宽。
"""
import ctypes
import os
import re
import threading
import time
from collections import deque
from ctypes import wintypes

MAX_TRIGGERS = 8
POLL_STALE = 90.0
MAX_EVENTS = 64

MOD_ALT = 0x0001
MOD_CONTROL = 0x0002
MOD_SHIFT = 0x0004
MOD_WIN = 0x0008
MOD_NOREPEAT = 0x4000
WM_HOTKEY = 0x0312
WM_QUIT = 0x0012
HOTKEY_ID_BASE = 0x5100

_MODS = {
    "ctrl": MOD_CONTROL, "control": MOD_CONTROL, "alt": MOD_ALT,
    "shift": MOD_SHIFT, "win": MOD_WIN, "meta": MOD_WIN,
}
_KEYS = {
    "space": 0x20, "enter": 0x0D, "return": 0x0D, "esc": 0x1B, "escape": 0x1B,
    "tab": 0x09, "backspace": 0x08, "delete": 0x2E, "del": 0x2E, "insert": 0x2D,
    "home": 0x24, "end": 0x23, "pageup": 0x21, "pagedown": 0x22,
    "left": 0x25, "up": 0x26, "right": 0x27, "down": 0x28,
}
_FKEY = re.compile(r"^f([1-9]|1\d|2[0-4])$")
_DAILY = re.compile(r"^([01]?\d|2[0-3]):([0-5]\d)$")


def _parse_hotkey(text):
    """'ctrl+alt+k' -> (mods, vk, 规范化标签)。"""
    parts = [p for p in str(text or "").replace(" ", "").split("+") if p]
    if not parts or len(parts) > 5:
        raise ValueError("热键写法不对，例如 F8 或 ctrl+alt+k")
    mods = 0
    base = ""
    for p in parts:
        low = p.lower()
        if low in _MODS:
            mods |= _MODS[low]
        elif base:
            raise ValueError("热键只能有一个主按键")
        else:
            base = low
    if not base:
        raise ValueError("热键缺少主按键")
    if len(base) == 1 and base.isascii() and base.isalnum():
        if not mods:
            raise ValueError("字母/数字热键要加 ctrl / alt / shift，避免影响打字")
        vk = ord(base.upper())
        label = base.upper()
    elif base in _KEYS:
        vk = _KEYS[base]
        label = base
    elif _FKEY.match(base):
        vk = 0x6F + int(base[1:])
        label = base.upper()
    else:
        raise ValueError("不认识的按键：%s" % base)
    names = [n for n, m in (("ctrl", MOD_CONTROL), ("alt", MOD_ALT), ("shift", MOD_SHIFT), ("win", MOD_WIN)) if mods & m]
    return mods, vk, "+".join(names + [label])


def _visible_titles():
    try:
        from . import desktop
        return [t for _hwnd, t in desktop._visible_windows()]
    except Exception:
        return []


def _file_sig(path):
    try:
        st = os.stat(path)
        return [int(st.st_mtime_ns), int(st.st_size)]
    except OSError:
        return None


def _expand(path):
    return os.path.normpath(os.path.expandvars(os.path.expanduser(str(path or "").strip())))


def _next_daily(hh, mm):
    now = time.time()
    lt = time.localtime(now)
    target = time.mktime((lt.tm_year, lt.tm_mon, lt.tm_mday, hh, mm, 0, 0, 0, -1))
    if target <= now:
        target += 86400
    return target


class _HotkeyThread(threading.Thread):
    """一个线程注册全部热键，WM_HOTKEY 到了就投事件。"""

    def __init__(self, pairs, push):
        threading.Thread.__init__(self)
        self.daemon = True
        self.pairs = pairs  # [(trigger_id, mods, vk, label)]
        self.push = push
        self.tid = 0
        self.errors = []
        self.ready = threading.Event()

    def run(self):
        u = ctypes.windll.user32
        k = ctypes.windll.kernel32
        u.RegisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int, wintypes.UINT, wintypes.UINT]
        u.RegisterHotKey.restype = wintypes.BOOL
        u.UnregisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int]
        u.UnregisterHotKey.restype = wintypes.BOOL
        u.GetMessageW.argtypes = [ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT]
        u.GetMessageW.restype = ctypes.c_int
        u.PostThreadMessageW.argtypes = [wintypes.DWORD, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
        u.PostThreadMessageW.restype = wintypes.BOOL
        self.tid = k.GetCurrentThreadId()
        registered = []
        try:
            for i, (tid, mods, vk, label) in enumerate(self.pairs):
                kid = HOTKEY_ID_BASE + i
                if u.RegisterHotKey(None, kid, mods | MOD_NOREPEAT, vk):
                    registered.append(kid)
                else:
                    self.errors.append("热键被占用或不可用：%s" % label)
            self.ready.set()
            msg = wintypes.MSG()
            while True:
                r = u.GetMessageW(ctypes.byref(msg), None, 0, 0)
                if r <= 0:
                    break
                if msg.message == WM_HOTKEY:
                    idx = int(msg.wParam) - HOTKEY_ID_BASE
                    if 0 <= idx < len(self.pairs):
                        self.push(self.pairs[idx][0], "hotkey", self.pairs[idx][3])
        except Exception as e:
            self.errors.append("热键线程出错：%s" % e)
        finally:
            self.ready.set()
            for kid in registered:
                try:
                    u.UnregisterHotKey(None, kid)
                except Exception:
                    pass

    def stop(self):
        if self.tid:
            try:
                ctypes.windll.user32.PostThreadMessageW(self.tid, WM_QUIT, 0, 0)
            except Exception:
                pass


class _Hub(object):
    def __init__(self):
        self.lock = threading.Lock()
        self.armed = False
        self.last_poll = 0.0
        self.specs = []
        self.events = deque(maxlen=MAX_EVENTS)
        self.state = {}
        self.errors = []
        self.hot = None
        self.watchdog = threading.Thread(target=self._watch, name="dk-events-watchdog")
        self.watchdog.daemon = True
        self.watchdog.start()

    def _watch(self):
        while True:
            time.sleep(2.0)
            with self.lock:
                stale = self.armed and (time.time() - self.last_poll > POLL_STALE)
            if stale:
                self.disarm()

    def _push(self, tid, typ, value):
        item = {"id": tid, "type": typ, "value": str(value), "at": round(time.time(), 3)}
        with self.lock:
            if self.armed:
                self.events.append(item)

    def _parse(self, raw, errors):
        if not isinstance(raw, dict):
            return None
        tid = str(raw.get("id") or "").strip()
        typ = str(raw.get("type") or "").strip().lower()
        if not tid or len(tid) > 64:
            errors.append("触发器缺少 id")
            return None
        if typ == "hotkey":
            try:
                mods, vk, label = _parse_hotkey(raw.get("key"))
            except ValueError as e:
                errors.append(str(e))
                return None
            return {"id": tid, "type": typ, "mods": mods, "vk": vk, "key": label}
        if typ == "every":
            try:
                sec = int(float(raw.get("sec")))
            except (TypeError, ValueError):
                errors.append("定时间隔应该是数字")
                return None
            if sec < 1 or sec > 86400:
                errors.append("定时间隔要在 1 秒 ~ 1 天之间")
                return None
            return {"id": tid, "type": typ, "sec": sec}
        if typ == "daily":
            m = _DAILY.match(str(raw.get("time") or "").strip())
            if not m:
                errors.append("每天触发时间写成 HH:MM，例如 08:30")
                return None
            return {"id": tid, "type": typ, "hh": int(m.group(1)), "mm": int(m.group(2))}
        if typ == "window":
            match = str(raw.get("match") or "").strip()
            st = str(raw.get("state") or "appear").strip().lower()
            if not match or len(match) > 100:
                errors.append("窗口触发要写标题关键词")
                return None
            if st not in ("appear", "gone"):
                errors.append("窗口触发只能选出现或消失")
                return None
            return {"id": tid, "type": typ, "match": match, "state": st}
        if typ == "file":
            path = _expand(raw.get("path"))
            mode = str(raw.get("mode") or "change").strip().lower()
            if not path or not os.path.isabs(path):
                errors.append("文件触发要写完整路径")
                return None
            if mode not in ("change", "appear"):
                errors.append("文件触发只能选有变化或出现")
                return None
            return {"id": tid, "type": typ, "path": path, "mode": mode}
        errors.append("不认识的触发类型：%s" % typ)
        return None

    def arm(self, raws):
        errors = []
        specs = []
        if not isinstance(raws, list) or not raws:
            return {"armed": False, "errors": ["没有启用任何触发器"], "hotkeys": []}
        if len(raws) > MAX_TRIGGERS:
            return {"armed": False, "errors": ["最多同时启用 %d 个触发器" % MAX_TRIGGERS], "hotkeys": []}
        seen = set()
        for raw in raws:
            spec = self._parse(raw, errors)
            if not spec:
                continue
            if spec["id"] in seen:
                errors.append("触发器 id 重复")
                continue
            seen.add(spec["id"])
            specs.append(spec)
        if not specs:
            # 新配置一个都用不了时保留原来的触发器，别让一次填错把正在跑的全关掉。
            return {"armed": False, "errors": errors or ["没有可用的触发器"], "hotkeys": []}

        now = time.time()
        state = {}
        titles = _visible_titles()
        low = [t.lower() for t in titles]
        for spec in specs:
            if spec["type"] == "every":
                state[spec["id"]] = now + spec["sec"]
            elif spec["type"] == "daily":
                state[spec["id"]] = _next_daily(spec["hh"], spec["mm"])
            elif spec["type"] == "window":
                state[spec["id"]] = any(spec["match"].lower() in t for t in low)
            elif spec["type"] == "file":
                state[spec["id"]] = _file_sig(spec["path"])

        # 校验通过后再换掉旧配置；换之前先把旧热键注销，否则同一个键注册不上。
        self.disarm()
        with self.lock:
            self.armed = True
            self.last_poll = now
            self.specs = specs
            self.state = state
            self.errors = list(errors)
            self.events.clear()

        hot = [s for s in specs if s["type"] == "hotkey"]
        labels = []
        if hot:
            pairs = [(s["id"], s["mods"], s["vk"], s["key"]) for s in hot]
            th = _HotkeyThread(pairs, self._push)
            self.hot = th
            th.start()
            th.ready.wait(1.0)
            if th.errors:
                errors.extend(th.errors)
                with self.lock:
                    self.errors = list(errors)
            labels = [s["key"] for s in hot]
        return {"armed": True, "count": len(specs), "errors": errors, "hotkeys": labels}

    def disarm(self):
        with self.lock:
            was = self.armed
            self.armed = False
            self.specs = []
            self.state = {}
            self.events.clear()
            th = self.hot
            self.hot = None
        if th is not None:
            th.stop()
            th.join(1.0)
        return {"armed": False, "wasArmed": was}

    def poll(self):
        now = time.time()
        out = []
        errors = []
        with self.lock:
            if not self.armed:
                return {"armed": False, "events": [], "errors": []}
            self.last_poll = now
            errors = list(self.errors)
            specs = list(self.specs)
            timers = []
            for spec in specs:
                if spec["type"] in ("every", "daily"):
                    nxt = self.state.get(spec["id"]) or 0
                    if now >= nxt:
                        if spec["type"] == "every":
                            self.state[spec["id"]] = now + spec["sec"]
                            timers.append((spec["id"], "every", time.strftime("%H:%M:%S")))
                        else:
                            self.state[spec["id"]] = _next_daily(spec["hh"], spec["mm"])
                            timers.append((spec["id"], "daily", "%02d:%02d" % (spec["hh"], spec["mm"])))
            out.extend(timers)

            windows = [s for s in specs if s["type"] == "window"]
            if windows:
                titles = _visible_titles()
                low = [t.lower() for t in titles]
                for spec in windows:
                    hit = ""
                    for t in titles:
                        if spec["match"].lower() in t.lower():
                            hit = t
                            break
                    was = bool(self.state.get(spec["id"]))
                    exists = bool(hit)
                    if spec["state"] == "appear" and exists and not was:
                        out.append((spec["id"], "window", hit or spec["match"]))
                    elif spec["state"] == "gone" and was and not exists:
                        out.append((spec["id"], "window", spec["match"]))
                    self.state[spec["id"]] = exists

            for spec in [s for s in specs if s["type"] == "file"]:
                sig = _file_sig(spec["path"])
                prev = self.state.get(spec["id"])
                if spec["mode"] == "appear":
                    fire = sig is not None and prev is None
                else:
                    # 「有变化」只针对原本就存在的文件，避免和「出现」重复触发。
                    fire = sig is not None and prev is not None and sig != prev
                if fire:
                    out.append((spec["id"], "file", spec["path"]))
                self.state[spec["id"]] = sig

            for ev in self.events:
                out.append((ev["id"], ev.get("type", ""), ev.get("value", "")))
            self.events.clear()

        self.last_poll = now
        return {
            "armed": True,
            "events": [{"id": i, "type": t, "value": str(v), "at": round(now, 3)} for i, t, v in out],
            "errors": errors,
        }


HUB = _Hub()


def arm(triggers):
    return HUB.arm(triggers)


def disarm():
    return HUB.disarm()


def poll():
    return HUB.poll()
