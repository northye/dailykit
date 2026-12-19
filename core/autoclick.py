# -*- coding: utf-8 -*-
"""鼠标连点器（Windows SendInput / mouse_event）+ 全局停止热键。"""
import ctypes
import threading
import time
from ctypes import wintypes

LEFT = {"down": 0x0002, "up": 0x0004}
RIGHT = {"down": 0x0008, "up": 0x0010}
MIDDLE = {"down": 0x0020, "up": 0x0040}


class Clicker(object):
    def __init__(self):
        self.thread = None
        self.stop_evt = threading.Event()
        self.state = {"running": False, "interval": 100, "button": "left", "count": 0, "done": 0, "startedAt": 0}
        self._lock = threading.Lock()

    def _click(self, button):
        u = ctypes.windll.user32
        pair = LEFT if button == "left" else (RIGHT if button == "right" else MIDDLE)
        u.mouse_event(pair["down"], 0, 0, 0, 0)
        time.sleep(0.012)
        u.mouse_event(pair["up"], 0, 0, 0, 0)

    def _loop(self, interval, button, count):
        done = 0
        while not self.stop_evt.is_set():
            self._click(button)
            done += 1
            with self._lock:
                self.state["done"] = done
            if count and done >= count:
                break
            if self.stop_evt.wait(max(0.01, interval / 1000.0)):
                break
        with self._lock:
            self.state["running"] = False
        self.thread = None

    def start(self, interval=100, button="left", count=0):
        with self._lock:
            if self.state["running"]:
                return {"ok": False, "error": "已经在运行了"}
        self.stop_evt.clear()
        with self._lock:
            self.state = {"running": True, "interval": int(interval), "button": button,
                          "count": int(count), "done": 0, "startedAt": time.time()}
        self.thread = threading.Thread(target=self._loop, args=(int(interval), button, int(count)), daemon=True)
        self.thread.start()
        return {"ok": True, "state": self.status()}

    def stop(self):
        self.stop_evt.set()
        with self._lock:
            self.state["running"] = False
        return {"ok": True, "state": self.status()}

    def status(self):
        with self._lock:
            s = dict(self.state)
        if s["running"]:
            s["elapsed"] = round(time.time() - s["startedAt"], 1)
        return s


CLICKER = Clicker()


# ---------------------------------------------------------------- 全局热键
MOD_NOREPEAT = 0x4000
WM_HOTKEY = 0x0312
WM_QUIT = 0x0012
VK_MAP = {"F6": 0x75, "F7": 0x76, "F8": 0x77, "F9": 0x78, "F10": 0x79, "F11": 0x7A, "F12": 0x7B}


class HotkeyThread(threading.Thread):
    def __init__(self, key, callback):
        threading.Thread.__init__(self)
        self.daemon = True
        self.key = key
        self.callback = callback
        self.ok = False
        self.alive = False
        self.tid = 0

    def run(self):
        try:
            user32 = ctypes.windll.user32
            kernel32 = ctypes.windll.kernel32
            self.tid = kernel32.GetCurrentThreadId()
            vk = VK_MAP.get(self.key)
            if not vk:
                return
            self.ok = bool(user32.RegisterHotKey(None, 1, MOD_NOREPEAT, vk))
            if not self.ok:
                return
            self.alive = True
            msg = wintypes.MSG()
            while True:
                r = user32.GetMessageW(ctypes.byref(msg), None, 0, 0)
                if r <= 0:
                    break
                if msg.message == WM_HOTKEY:
                    try:
                        self.callback()
                    except Exception:
                        pass
            user32.UnregisterHotKey(None, 1)
        except Exception:
            pass
        finally:
            self.alive = False

    def stop(self):
        try:
            if self.tid:
                ctypes.windll.user32.PostThreadMessageW(self.tid, WM_QUIT, 0, 0)
        except Exception:
            pass
        self.alive = False


_HK = {"thread": None, "key": "F8", "ok": False}


def set_hotkey(key, callback):
    old = _HK.get("thread")
    if old is not None:
        old.stop()
        time.sleep(0.15)
    key = key if key in VK_MAP else "F8"
    t = HotkeyThread(key, callback)
    _HK["thread"] = t
    _HK["key"] = key
    t.start()
    time.sleep(0.25)
    _HK["ok"] = bool(t.ok)
    return {"key": key, "ok": _HK["ok"], "keys": list(VK_MAP.keys())}


def hotkey_state():
    return {"key": _HK.get("key"), "ok": bool(_HK.get("ok")), "keys": list(VK_MAP.keys())}
