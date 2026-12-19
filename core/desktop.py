# -*- coding: utf-8 -*-
"""电脑控制：打开文件 / 网址、鼠标、键盘、音量、剪贴板（仅 Windows）。"""
import ctypes
import os
import platform
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
import zipfile
from ctypes import wintypes

# 鼠标移动 / 点击前，如果光标停在屏幕左上角就当作「急停」，
# 这样积木把鼠标带着乱跑时，人把鼠标甩到左上角就能停住。
FAILSAFE_POINT = (0, 0)

MAX_TEXT = 2000
MAX_CLIP = 100000
MAX_OPEN = 2000
MAX_PATH = 1000
MAX_READ = 200000
MAX_WRITE = 1000000
MAX_HTTP = 200000
MAX_LIST = 300
HTTP_TIMEOUT = 15
MAX_DOWNLOAD = 50 * 1024 * 1024
MAX_CMD_OUT = 20000
MAX_FIND = 300

_KEYEVENTF_KEYUP = 0x0002
_KEYEVENTF_EXTENDEDKEY = 0x0001
_KEYEVENTF_UNICODE = 0x0004

_EXTENDED_VK = {
    0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x2C, 0x5B, 0x5C,
}

_VK = {
    "ctrl": 0x11, "control": 0x11, "shift": 0x10, "alt": 0x12, "win": 0x5B, "meta": 0x5B,
    "enter": 0x0D, "return": 0x0D, "esc": 0x1B, "escape": 0x1B, "tab": 0x09,
    "space": 0x20, "backspace": 0x08, "delete": 0x2E, "del": 0x2E, "insert": 0x2D,
    "home": 0x24, "end": 0x23, "pageup": 0x21, "pagedown": 0x22,
    "left": 0x25, "up": 0x26, "right": 0x27, "down": 0x28,
    "capslock": 0x14, "printscreen": 0x2C, "pause": 0x13, "apps": 0x5D,
}
for _i in range(1, 25):
    _VK["f%d" % _i] = 0x6F + _i


class DesktopError(Exception):
    """电脑操作失败（信息直接给用户看）。"""


_lock = threading.Lock()


def _require_windows():
    if sys.platform != "win32":
        raise DesktopError("电脑控制只支持 Windows")


def _user32():
    _require_windows()
    return ctypes.windll.user32


def _kernel32():
    _require_windows()
    return ctypes.windll.kernel32


# ------------------------------------------------------------------ 基础读状态
def _cursor_point():
    pt = wintypes.POINT()
    if ctypes.windll.user32.GetCursorPos(ctypes.byref(pt)):
        return int(pt.x), int(pt.y)
    return None


def screen_size(_args=None):
    u = _user32()
    u.SetProcessDPIAware()
    return {"w": int(u.GetSystemMetrics(0)), "h": int(u.GetSystemMetrics(1))}


def cursor_pos(_args=None):
    _require_windows()
    p = _cursor_point()
    if not p:
        raise DesktopError("读不到鼠标位置")
    return {"x": p[0], "y": p[1], "text": "%d, %d" % p}


def _check_failsafe():
    p = _cursor_point()
    if p is not None and p == FAILSAFE_POINT:
        raise DesktopError("已急停：鼠标在屏幕左上角（把鼠标挪开再运行）")


# ------------------------------------------------------------------ 打开
def open_target(args):
    target = str((args or {}).get("target") or "").strip()
    if not target:
        raise DesktopError("没说要打开什么")
    if len(target) > MAX_OPEN:
        raise DesktopError("路径太长了")
    low = target.lower()
    if low.startswith(("http://", "https://")):
        webbrowser.open(target)
        return {"opened": target}
    p = os.path.expandvars(os.path.expanduser(target))
    if not os.path.exists(p):
        raise DesktopError("找不到这个文件或文件夹：%s" % target)
    os.startfile(p)
    return {"opened": p}


# ------------------------------------------------------------------ 鼠标
def _need_num(args, key, lo, hi):
    try:
        v = int(float((args or {}).get(key)))
    except (TypeError, ValueError):
        raise DesktopError("参数 %s 应该是数字" % key)
    if v < lo or v > hi:
        raise DesktopError("参数 %s 超出范围（%d ~ %d）" % (key, lo, hi))
    return v


def mouse_move(args):
    u = _user32()
    _check_failsafe()
    x = _need_num(args, "x", -20000, 20000)
    y = _need_num(args, "y", -20000, 20000)
    if not u.SetCursorPos(x, y):
        raise DesktopError("移动鼠标失败")
    return {"x": x, "y": y}


def _mouse_click_once(u, down, up):
    u.mouse_event(down, 0, 0, 0, 0)
    time.sleep(0.012)
    u.mouse_event(up, 0, 0, 0, 0)


def mouse_click(args):
    u = _user32()
    _check_failsafe()
    mode = str((args or {}).get("mode") or "left").lower()
    if mode == "left":
        _mouse_click_once(u, 0x0002, 0x0004)
    elif mode == "right":
        _mouse_click_once(u, 0x0008, 0x0010)
    elif mode == "middle":
        _mouse_click_once(u, 0x0020, 0x0040)
    elif mode == "double":
        for _ in range(2):
            _mouse_click_once(u, 0x0002, 0x0004)
            time.sleep(0.05)
    else:
        raise DesktopError("不认识的点击方式：%s" % mode)
    return {"mode": mode}


def mouse_scroll(args):
    u = _user32()
    _check_failsafe()
    n = _need_num(args, "amount", -50, 50)
    if n:
        u.mouse_event(0x0800, 0, 0, 120 * n, 0)
    return {"amount": n}


# ------------------------------------------------------------------ 键盘
def _vk_of(token):
    t = token.strip().lower()
    if not t:
        raise DesktopError("按键是空的")
    if t in _VK:
        return _VK[t], _VK[t] in _EXTENDED_VK
    if len(t) == 1:
        ch = t.upper()
        if "A" <= ch <= "Z" or "0" <= ch <= "9":
            return ord(ch), False
        code = ctypes.windll.user32.VkKeyScanW(ord(t))
        if code != -1:
            return code & 0xFF, False
    raise DesktopError("不认识的按键：%s" % token)


def key_combo(args):
    u = _user32()
    _check_failsafe()
    combo = str((args or {}).get("combo") or "").strip()
    if not combo:
        raise DesktopError("没说要按什么键")
    if len(combo) > 60:
        raise DesktopError("按键组合太长了")
    parts = [p for p in combo.replace(" ", "").split("+") if p]
    if not parts or len(parts) > 4:
        raise DesktopError("按键写法不对，例如 ctrl+shift+s")
    keys = [_vk_of(p) for p in parts]
    with _lock:
        for vk, ext in keys[:-1]:
            u.keybd_event(vk, 0, _KEYEVENTF_EXTENDEDKEY if ext else 0, 0)
            time.sleep(0.008)
        vk, ext = keys[-1]
        u.keybd_event(vk, 0, _KEYEVENTF_EXTENDEDKEY if ext else 0, 0)
        time.sleep(0.01)
        u.keybd_event(vk, 0, (_KEYEVENTF_EXTENDEDKEY if ext else 0) | _KEYEVENTF_KEYUP, 0)
        for vk, ext in reversed(keys[:-1]):
            u.keybd_event(vk, 0, (_KEYEVENTF_EXTENDEDKEY if ext else 0) | _KEYEVENTF_KEYUP, 0)
            time.sleep(0.008)
    return {"combo": combo}


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_void_p),
    ]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_void_p),
    ]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [
        ("uMsg", wintypes.DWORD), ("wParamL", wintypes.WORD), ("wParamH", wintypes.WORD),
    ]


class _INPUTUNION(ctypes.Union):
    _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT), ("hi", HARDWAREINPUT)]


class INPUT(ctypes.Structure):
    _anonymous_ = ("u",)
    _fields_ = [("type", wintypes.DWORD), ("u", _INPUTUNION)]


def _send_unicode(code, up):
    inp = INPUT()
    inp.type = 1
    inp.ki = KEYBDINPUT(0, code, _KEYEVENTF_UNICODE | (_KEYEVENTF_KEYUP if up else 0), 0, None)
    if not ctypes.windll.user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT)):
        raise DesktopError("输入文字失败（目标窗口可能不接受输入）")


def type_text(args):
    _user32()
    _check_failsafe()
    text = str((args or {}).get("text") or "")
    if not text:
        return {"chars": 0}
    if len(text) > MAX_TEXT:
        raise DesktopError("一次最多输入 %d 个字" % MAX_TEXT)
    raw = text.encode("utf-16-le", "surrogatepass")
    units = [raw[i] | (raw[i + 1] << 8) for i in range(0, len(raw), 2)]
    with _lock:
        for code in units:
            _send_unicode(code, False)
            _send_unicode(code, True)
            time.sleep(0.004)
    return {"chars": len(text)}


# ------------------------------------------------------------------ 音量
_VOLUME = {"up": 0xAF, "down": 0xAE, "mute": 0xAD}


def volume(args):
    u = _user32()
    action = str((args or {}).get("action") or "up").lower()
    if action not in _VOLUME:
        raise DesktopError("不认识的音量操作：%s" % action)
    times = 1
    if action != "mute":
        times = _need_num(args, "times", 1, 50) if (args or {}).get("times") else 1
    vk = _VOLUME[action]
    with _lock:
        for _ in range(times):
            u.keybd_event(vk, 0, 0, 0)
            u.keybd_event(vk, 0, _KEYEVENTF_KEYUP, 0)
            time.sleep(0.03)
    return {"action": action, "times": times}


# ------------------------------------------------------------------ 剪贴板
CF_UNICODETEXT = 13
GMEM_MOVEABLE = 0x0002
GMEM_ZEROINIT = 0x0040


def _open_clipboard():
    u = _user32()
    for _ in range(12):
        if u.OpenClipboard(None):
            return u
        time.sleep(0.02)
    raise DesktopError("剪贴板正被别的程序占用，稍后再试")


def clip_set(args):
    text = str((args or {}).get("text") or "")
    if len(text) > MAX_CLIP:
        raise DesktopError("剪贴板内容太长了")
    u = _open_clipboard()
    k = _kernel32()
    try:
        u.EmptyClipboard()
        size = (len(text) + 1) * 2
        h = k.GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, size)
        if not h:
            raise DesktopError("内存不足，写不进剪贴板")
        p = k.GlobalLock(h)
        try:
            ctypes.memmove(p, text.encode("utf-16-le") + b"\x00\x00", size)
        finally:
            k.GlobalUnlock(h)
        if not u.SetClipboardData(CF_UNICODETEXT, h):
            raise DesktopError("写剪贴板失败")
    finally:
        u.CloseClipboard()
    return {"chars": len(text)}


def clip_get(_args=None):
    u = _open_clipboard()
    k = _kernel32()
    try:
        h = u.GetClipboardData(CF_UNICODETEXT)
        if not h:
            return {"text": ""}
        p = k.GlobalLock(h)
        if not p:
            return {"text": ""}
        try:
            text = ctypes.wstring_at(p)
        finally:
            k.GlobalUnlock(h)
        return {"text": text}
    finally:
        u.CloseClipboard()


# ------------------------------------------------------------------ 参数工具
def _need_str(args, key, maxlen, required=True):
    v = str((args or {}).get(key) or "").strip()
    if not v:
        if required:
            raise DesktopError("参数 %s 不能为空" % key)
        return ""
    if len(v) > maxlen:
        raise DesktopError("参数 %s 太长了（最多 %d 字）" % (key, maxlen))
    return v


def _abs_path(value, key="path"):
    p = str(value or "").strip()
    if not p:
        raise DesktopError("路径是空的")
    if len(p) > MAX_PATH:
        raise DesktopError("路径太长了")
    p = os.path.expandvars(os.path.expanduser(p))
    if not os.path.isabs(p):
        raise DesktopError("请写完整路径，例如 C:\\Users\\你\\a.txt")
    return os.path.normpath(p)


# ------------------------------------------------------------------ 窗口
def _visible_windows():
    u = _user32()
    cb_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    found = []

    def cb(hwnd, _lp):
        try:
            if not u.IsWindowVisible(hwnd):
                return True
            n = u.GetWindowTextLengthW(hwnd)
            if n <= 0:
                return True
            buf = ctypes.create_unicode_buffer(n + 1)
            u.GetWindowTextW(hwnd, buf, n + 1)
            title = (buf.value or "").strip()
            if title:
                found.append((hwnd, title))
        except Exception:
            pass
        return True

    u.EnumWindows(cb_type(cb), 0)
    return found


def win_list(_args=None):
    u = _user32()
    wins = _visible_windows()[:MAX_LIST]
    lines = []
    for hwnd, title in wins:
        if title == "Program Manager":
            continue
        lines.append(title.replace("\r", " ").replace("\n", " ")[:120])
    return {"count": len(lines), "text": "\n".join(lines)}


def _find_hwnd(match):
    u = _user32()
    key = str(match or "").strip().lower()
    if not key:
        h = u.GetForegroundWindow()
        if not h:
            raise DesktopError("拿不到当前窗口")
        return h
    for hwnd, title in _visible_windows():
        if key in title.lower():
            return hwnd
    raise DesktopError("没找到标题包含「%s」的窗口" % match)


def _window_title(hwnd):
    u = _user32()
    n = u.GetWindowTextLengthW(hwnd)
    buf = ctypes.create_unicode_buffer(n + 1)
    u.GetWindowTextW(hwnd, buf, n + 1)
    return (buf.value or "").strip()


def win_active(_args=None):
    h = _user32().GetForegroundWindow()
    if not h:
        raise DesktopError("拿不到当前窗口")
    return {"text": _window_title(h)}


def win_do(args):
    u = _user32()
    action = str((args or {}).get("action") or "").lower()
    match = str((args or {}).get("match") or "").strip()
    if len(match) > 200:
        raise DesktopError("窗口标题太长了")
    if action == "close" and not match:
        raise DesktopError("关窗口要写标题关键词，不能关“当前窗口”")
    hwnd = _find_hwnd(match)
    title = _window_title(hwnd)
    if not title:
        raise DesktopError("没找到可操作的窗口")
    if action == "activate":
        u.ShowWindow(hwnd, 9)  # SW_RESTORE
        if not u.SetForegroundWindow(hwnd):
            try:
                u.SwitchToThisWindow(hwnd, True)
            except Exception:
                pass
        return {"title": title, "action": action}
    if action == "min":
        u.ShowWindow(hwnd, 6)  # SW_MINIMIZE
        return {"title": title, "action": action}
    if action == "max":
        u.ShowWindow(hwnd, 3)  # SW_MAXIMIZE
        return {"title": title, "action": action}
    if action == "close":
        u.PostMessageW(hwnd, 0x0010, 0, 0)  # WM_CLOSE
        return {"title": title, "action": action}
    raise DesktopError("不认识的窗口操作：%s" % action)


# ------------------------------------------------------------------ 启动程序
def launch(args):
    _require_windows()
    target = _need_str(args, "target", 1000)
    extra = str((args or {}).get("args") or "")
    if len(extra) > 1000:
        raise DesktopError("程序参数太长了")
    cwd = str((args or {}).get("cwd") or "").strip()
    if cwd:
        cwd = _abs_path(cwd, "cwd")
        if not os.path.isdir(cwd):
            raise DesktopError("工作目录不存在：%s" % cwd)
    shell32 = ctypes.windll.shell32
    shell32.ShellExecuteW.restype = ctypes.c_void_p
    r = shell32.ShellExecuteW(None, "open", target, extra or None, cwd or None, 1)
    if not r or int(r) <= 32:
        raise DesktopError("启动失败（找不到这个程序，或没有权限）")
    return {"target": target}


# ------------------------------------------------------------------ 鼠标拖拽
def mouse_drag(args):
    u = _user32()
    _check_failsafe()
    x = _need_num(args, "x", -20000, 20000)
    y = _need_num(args, "y", -20000, 20000)
    btn = str((args or {}).get("button") or "left").lower()
    buttons = {"left": (0x0002, 0x0004), "right": (0x0008, 0x0010)}
    if btn not in buttons:
        raise DesktopError("不认识的鼠标键：%s" % btn)
    down, up = buttons[btn]
    start = _cursor_point() or (x, y)
    steps = 24
    with _lock:
        u.mouse_event(down, 0, 0, 0, 0)
        try:
            for i in range(1, steps + 1):
                nx = start[0] + (x - start[0]) * i // steps
                ny = start[1] + (y - start[1]) * i // steps
                u.SetCursorPos(nx, ny)
                time.sleep(0.008)
        finally:
            u.mouse_event(up, 0, 0, 0, 0)
    return {"x": x, "y": y, "button": btn}


# ------------------------------------------------------------------ 屏幕
def _run_ps(script, timeout=30, env_extra=None):
    _require_windows()
    env = os.environ.copy()
    if env_extra:
        env.update(env_extra)
    try:
        r = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
            capture_output=True, text=True, errors="replace", timeout=timeout, env=env,
            creationflags=0x08000000,
        )
    except FileNotFoundError:
        raise DesktopError("找不到 PowerShell")
    except subprocess.TimeoutExpired:
        raise DesktopError("系统命令超时了")
    if r.returncode != 0:
        msg = (r.stderr or r.stdout or "").strip()
        raise DesktopError("系统命令失败：%s" % (msg[-200:] or ("退出码 %d" % r.returncode)))
    return r.stdout


SHOT_PS = (
    "Add-Type -AssemblyName System.Windows.Forms,System.Drawing;"
    "$b=[System.Windows.Forms.SystemInformation]::VirtualScreen;"
    "$bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height;"
    "$g=[System.Drawing.Graphics]::FromImage($bmp);"
    "$g.CopyFromScreen($b.Left,$b.Top,0,0,$bmp.Size);"
    "$bmp.Save($env:DK_SHOT,[System.Drawing.Imaging.ImageFormat]::Png);"
    "$g.Dispose();$bmp.Dispose();"
)

SPEAK_PS = (
    "Add-Type -AssemblyName System.Speech;"
    "$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;"
    "$s.Speak($env:DK_SAY);"
)


def screenshot(args):
    _require_windows()
    p = _abs_path((args or {}).get("path"))
    if not p.lower().endswith(".png"):
        p += ".png"
    parent = os.path.dirname(p)
    if not os.path.isdir(parent):
        raise DesktopError("要保存的文件夹不存在：%s" % parent)
    _run_ps(SHOT_PS, timeout=45, env_extra={"DK_SHOT": p})
    if not os.path.isfile(p):
        raise DesktopError("截图没有保存成功")
    return {"path": p, "bytes": os.path.getsize(p)}


def pixel(args):
    u = _user32()
    g = ctypes.windll.gdi32
    x = _need_num(args, "x", -20000, 20000)
    y = _need_num(args, "y", -20000, 20000)
    hdc = u.GetDC(None)
    if not hdc:
        raise DesktopError("拿不到屏幕画布")
    g.GetPixel.restype = ctypes.c_uint32
    try:
        color = g.GetPixel(hdc, x, y)
    finally:
        u.ReleaseDC(None, hdc)
    if color == 0xFFFFFFFF:
        raise DesktopError("坐标超出屏幕范围")
    return {"text": "#%02X%02X%02X" % (color & 0xFF, (color >> 8) & 0xFF, (color >> 16) & 0xFF)}


# ------------------------------------------------------------------ 系统信息
class MEMORYSTATUSEX(ctypes.Structure):
    _fields_ = [
        ("dwLength", wintypes.DWORD), ("dwMemoryLoad", wintypes.DWORD),
        ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
        ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
        ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
        ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
    ]


class SYSTEM_POWER_STATUS(ctypes.Structure):
    _fields_ = [
        ("ACLineStatus", wintypes.BYTE), ("BatteryFlag", wintypes.BYTE),
        ("BatteryLifePercent", wintypes.BYTE), ("Reserved1", wintypes.BYTE),
        ("BatteryLifeTime", wintypes.DWORD), ("BatteryFullLifeTime", wintypes.DWORD),
    ]


def _local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except OSError:
        return ""
    finally:
        s.close()


def _uptime_text():
    k = ctypes.windll.kernel32
    k.GetTickCount64.restype = ctypes.c_ulonglong
    sec = int(k.GetTickCount64() // 1000)
    d, sec = divmod(sec, 86400)
    h, sec = divmod(sec, 3600)
    m = sec // 60
    if d:
        return "%d 天 %d 小时 %d 分" % (d, h, m)
    if h:
        return "%d 小时 %d 分" % (h, m)
    return "%d 分" % m


def sysinfo(args):
    _require_windows()
    what = str((args or {}).get("what") or "").lower()
    if what == "user":
        return {"text": os.environ.get("USERNAME", "")}
    if what == "host":
        return {"text": socket.gethostname()}
    if what == "os":
        return {"text": "%s %s" % (platform.system(), platform.release())}
    if what == "cpu":
        return {"text": "%s 核" % (os.cpu_count() or "?")}
    if what == "mem":
        m = MEMORYSTATUSEX()
        m.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):
            raise DesktopError("读不到内存信息")
        return {"text": "共 %.1f GB，可用 %.1f GB" % (m.ullTotalPhys / 1073741824.0,
                                                   m.ullAvailPhys / 1073741824.0)}
    if what == "disk":
        drive = os.environ.get("SystemDrive", "C:") + "\\"
        try:
            total, _used, free = shutil.disk_usage(drive)
        except OSError as e:
            raise DesktopError("读不到磁盘信息：%s" % e)
        return {"text": "%s 剩余 %.1f GB / 共 %.1f GB" % (drive, free / 1073741824.0,
                                                        total / 1073741824.0)}
    if what == "uptime":
        return {"text": _uptime_text()}
    if what == "ip":
        ip = _local_ip()
        if not ip:
            raise DesktopError("没连上网络，读不到 IP")
        return {"text": ip}
    raise DesktopError("不认识的系统信息：%s" % what)


def battery(_args=None):
    _require_windows()
    st = SYSTEM_POWER_STATUS()
    if not ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(st)):
        raise DesktopError("读不到电池信息")
    if st.BatteryLifePercent == 255:
        return {"text": "没有电池（台式机）"}
    suffix = "，充电中" if st.ACLineStatus == 1 else ""
    return {"text": "%d%%%s" % (st.BatteryLifePercent, suffix)}


_CSIDL = {
    "desktop": 0x10, "documents": 0x05, "pictures": 0x27,
    "music": 0x0D, "videos": 0x0E, "appdata": 0x1A,
}


def _shell_folder(csidl):
    buf = ctypes.create_unicode_buffer(260)
    try:
        hr = ctypes.windll.shell32.SHGetFolderPathW(None, csidl, None, 0, buf)
        if hr == 0 and buf.value:
            return buf.value
    except Exception:
        pass
    return ""


def special_dir(args):
    name = str((args or {}).get("name") or "").lower()
    if name == "downloads":
        p = os.path.join(os.environ.get("USERPROFILE", ""), "Downloads")
    elif name == "temp":
        p = os.environ.get("TEMP", "")
    elif name in _CSIDL:
        p = _shell_folder(_CSIDL[name])
    else:
        raise DesktopError("不认识的文件夹：%s" % name)
    if not p or not os.path.isdir(p):
        raise DesktopError("找不到这个系统文件夹：%s" % name)
    return {"path": p, "text": p}


def beep(args):
    _require_windows()
    freq = _need_num(args, "freq", 37, 20000)
    ms = _need_num(args, "ms", 30, 2000)
    try:
        import winsound
        winsound.Beep(freq, ms)
    except Exception as e:
        raise DesktopError("响不了：%s" % e)
    return {"freq": freq, "ms": ms}


def speak(args):
    _require_windows()
    text = _need_str(args, "text", 500)
    env = {"DK_SAY": text}

    def worker():
        try:
            _run_ps(SPEAK_PS, timeout=120, env_extra=env)
        except Exception:
            pass

    threading.Thread(target=worker, daemon=True).start()
    return {"chars": len(text)}


def lock(_args=None):
    _require_windows()
    if not ctypes.windll.user32.LockWorkStation():
        raise DesktopError("锁屏失败")
    return {"ok": True}


# ------------------------------------------------------------------ 文件
def file_read(args):
    p = _abs_path((args or {}).get("path"))
    if not os.path.isfile(p):
        raise DesktopError("找不到这个文件：%s" % p)
    if os.path.getsize(p) > MAX_READ:
        raise DesktopError("文件太大了（最多 %d 字节）" % MAX_READ)
    with open(p, "rb") as f:
        raw = f.read()
    if b"\x00" in raw[:4096]:
        raise DesktopError("这是二进制文件，读不了")
    for enc in ("utf-8-sig", "utf-8", "gbk"):
        try:
            return {"text": raw.decode(enc), "chars": len(raw)}
        except UnicodeDecodeError:
            continue
    raise DesktopError("文件编码认不出来（试试另存为 UTF-8）")


def file_write(args):
    p = _abs_path((args or {}).get("path"))
    text = str((args or {}).get("text") or "")
    mode = str((args or {}).get("mode") or "w").lower()
    if mode not in ("w", "a"):
        raise DesktopError("写入方式只能是覆盖或追加")
    if len(text.encode("utf-8")) > MAX_WRITE:
        raise DesktopError("内容太长了（最多 1 MB）")
    parent = os.path.dirname(p)
    if not os.path.isdir(parent):
        raise DesktopError("要保存的文件夹不存在：%s" % parent)
    with open(p, mode, encoding="utf-8", newline="") as f:
        f.write(text)
    return {"path": p, "bytes": os.path.getsize(p)}


def file_list(args):
    p = _abs_path((args or {}).get("path"))
    if not os.path.isdir(p):
        raise DesktopError("找不到这个文件夹：%s" % p)
    rows = []
    try:
        names = sorted(os.listdir(p))
    except OSError as e:
        raise DesktopError("读不了这个文件夹：%s" % e)
    for n in names[:MAX_LIST]:
        rows.append(n + ("\\" if os.path.isdir(os.path.join(p, n)) else ""))
    return {"count": len(rows), "text": "\n".join(rows)}


def file_exists(args):
    p = _abs_path((args or {}).get("path"))
    return {"exists": bool(os.path.exists(p)), "dir": bool(os.path.isdir(p))}


def folder_create(args):
    p = _abs_path((args or {}).get("path"))
    if os.path.isfile(p):
        raise DesktopError("这里已经有同名文件了：%s" % p)
    try:
        os.makedirs(p, exist_ok=True)
    except OSError as e:
        raise DesktopError("建不了文件夹：%s" % e)
    return {"path": p}


class SHFILEOPSTRUCTW(ctypes.Structure):
    _fields_ = [
        ("hwnd", wintypes.HWND), ("wFunc", wintypes.UINT),
        ("pFrom", wintypes.LPCWSTR), ("pTo", wintypes.LPCWSTR),
        ("fFlags", wintypes.WORD), ("fAnyOperationsAborted", wintypes.BOOL),
        ("hNameMappings", ctypes.c_void_p), ("lpszProgressTitle", wintypes.LPCWSTR),
    ]


def recycle(args):
    _require_windows()
    p = _abs_path((args or {}).get("path"))
    if not os.path.exists(p):
        raise DesktopError("找不到这个文件或文件夹：%s" % p)
    drive, rest = os.path.splitdrive(p)
    if not rest.strip("\\/"):
        raise DesktopError("不能删除整个磁盘")
    if p.rstrip("\\/").lower() in (os.environ.get("USERPROFILE", "").rstrip("\\/").lower(),
                                   os.environ.get("WINDIR", "").rstrip("\\/").lower()):
        raise DesktopError("这个文件夹不能删")
    low = p.rstrip("\\/").lower()
    for env in ("WINDIR", "ProgramFiles", "ProgramFiles(x86)", "ProgramData"):
        base = os.environ.get(env, "").rstrip("\\/").lower()
        if base and (low == base or low.startswith(base + "\\")):
            raise DesktopError("不能删除系统目录：%s" % p)
    buf = ctypes.create_unicode_buffer(p + "\x00\x00")
    flags = 0x0004 | 0x0010 | 0x0040 | 0x0400  # SILENT|NOCONFIRMATION|ALLOWUNDO|NOERRORUI
    op = SHFILEOPSTRUCTW(None, 3, ctypes.cast(buf, wintypes.LPCWSTR), None, flags, False, None, None)
    rc = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
    if rc != 0:
        raise DesktopError("移到回收站失败（错误码 %d）" % rc)
    return {"path": p}


# ------------------------------------------------------------------ 网络
def _http_read(req):
    try:
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as r:
            status = r.status
            charset = r.headers.get_content_charset()
            raw = r.read(MAX_HTTP + 1)
            final = r.geturl()
    except urllib.error.HTTPError as e:
        raise DesktopError("网址返回 %d" % e.code)
    except urllib.error.URLError as e:
        raise DesktopError("读不了这个网址：%s" % e.reason)
    except OSError as e:
        raise DesktopError("读不了这个网址：%s" % e)
    if len(raw) > MAX_HTTP:
        raise DesktopError("网页太大了（最多 %d 字节）" % MAX_HTTP)
    text = None
    for enc in ([charset] if charset else []) + ["utf-8", "gbk"]:
        try:
            text = raw.decode(enc)
            break
        except (UnicodeDecodeError, LookupError):
            continue
    if text is None:
        text = raw.decode("utf-8", "replace")
    return {"text": text, "status": status, "url": final}


def http_get(args):
    _require_windows()
    url = _need_str(args, "url", 2000)
    low = url.lower()
    if not low.startswith(("http://", "https://")):
        raise DesktopError("只能读 http:// 或 https:// 网址")
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) DailyKit/1.0",
    })
    return _http_read(req)


# ------------------------------------------------------------------ 窗口进阶
def _opt_num(args, key, lo, hi, default=0):
    v = (args or {}).get(key)
    if v is None or v == "":
        return default
    return _need_num(args, key, lo, hi)


def _rect_of(hwnd):
    u = _user32()
    u.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
    u.GetWindowRect.restype = wintypes.BOOL
    r = wintypes.RECT()
    if not u.GetWindowRect(ctypes.c_void_p(int(hwnd)), ctypes.byref(r)):
        raise DesktopError("读不到窗口位置")
    return int(r.left), int(r.top), int(r.right - r.left), int(r.bottom - r.top)


def _window_pid(hwnd):
    u = _user32()
    u.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    pid = wintypes.DWORD()
    u.GetWindowThreadProcessId(ctypes.c_void_p(int(hwnd)), ctypes.byref(pid))
    return int(pid.value)


def _process_name(pid):
    k = _kernel32()
    k.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    k.OpenProcess.restype = wintypes.HANDLE
    k.CloseHandle.argtypes = [wintypes.HANDLE]
    k.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD,
                                             wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    k.QueryFullProcessImageNameW.restype = wintypes.BOOL
    h = k.OpenProcess(0x1000, False, int(pid))
    if not h:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(1024)
        n = wintypes.DWORD(1024)
        if k.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)):
            return os.path.basename(buf.value)
    finally:
        k.CloseHandle(h)
    return ""


def win_geom(args):
    match = _need_str(args, "match", 200, required=False)
    hwnd = _find_hwnd(match)
    x, y, w, h = _rect_of(hwnd)
    pid = _window_pid(hwnd)
    name = _process_name(pid) if pid else ""
    title = _window_title(hwnd)
    return {
        "title": title, "pid": pid, "process": name, "x": x, "y": y, "w": w, "h": h,
        "text": "%s（%s）\n位置 x=%d y=%d，大小 %d×%d" % (title, name or "?", x, y, w, h),
    }


def win_move(args):
    u = _user32()
    match = _need_str(args, "match", 200, required=False)
    hwnd = _find_hwnd(match)
    x = _need_num(args, "x", -30000, 30000)
    y = _need_num(args, "y", -30000, 30000)
    w = _opt_num(args, "w", 0, 20000)
    h = _opt_num(args, "h", 0, 20000)
    if w and h:
        ok = u.MoveWindow(ctypes.c_void_p(int(hwnd)), x, y, w, h, True)
    else:
        u.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int,
                                   ctypes.c_int, ctypes.c_int, wintypes.UINT]
        u.SetWindowPos.restype = wintypes.BOOL
        ok = u.SetWindowPos(ctypes.c_void_p(int(hwnd)), None, x, y, 0, 0, 0x0001 | 0x0004)
    if not ok:
        raise DesktopError("移动窗口失败")
    rx, ry, rw, rh = _rect_of(hwnd)
    return {"x": rx, "y": ry, "w": rw, "h": rh}


def win_top(args):
    u = _user32()
    if not (args or {}).get("match"):
        raise DesktopError("置顶要写窗口标题关键词")
    hwnd = _find_hwnd(args.get("match"))
    on = bool((args or {}).get("on", True))
    u.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int,
                               ctypes.c_int, ctypes.c_int, wintypes.UINT]
    u.SetWindowPos.restype = wintypes.BOOL
    if not u.SetWindowPos(ctypes.c_void_p(int(hwnd)), ctypes.c_void_p(-1 if on else -2),
                          0, 0, 0, 0, 0x0001 | 0x0002):
        raise DesktopError("置顶设置失败")
    return {"title": _window_title(hwnd), "on": on}


_MOUSE_BUTTONS = {"left": (0x0002, 0x0004), "right": (0x0008, 0x0010), "middle": (0x0020, 0x0040)}


def win_click(args):
    u = _user32()
    _check_failsafe()
    match = _need_str(args, "match", 200, required=False)
    hwnd = _find_hwnd(match)
    x = _need_num(args, "x", -10000, 10000)
    y = _need_num(args, "y", -10000, 10000)
    mode = str((args or {}).get("button") or "left").lower()
    if mode == "double":
        mode = "left"
        double = True
    else:
        double = False
    if mode not in _MOUSE_BUTTONS:
        raise DesktopError("不认识的鼠标键：%s" % mode)
    if (args or {}).get("activate", True):
        u.ShowWindow(ctypes.c_void_p(int(hwnd)), 9)
        u.SetForegroundWindow(ctypes.c_void_p(int(hwnd)))
        time.sleep(0.15)
    pt = wintypes.POINT(x, y)
    u.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]
    if not u.ClientToScreen(ctypes.c_void_p(int(hwnd)), ctypes.byref(pt)):
        raise DesktopError("换算窗口坐标失败")
    u.SetCursorPos(pt.x, pt.y)
    time.sleep(0.05)
    down, up = _MOUSE_BUTTONS[mode]
    clicks = 2 if double else 1
    for i in range(clicks):
        _mouse_click_once(u, down, up)
        if i + 1 < clicks:
            time.sleep(0.05)
    return {"x": pt.x, "y": pt.y, "button": mode, "double": double}


def win_wait(args):
    match = _need_str(args, "match", 200)
    timeout = _need_num(args, "timeout", 1, 60)
    mode = str((args or {}).get("mode") or "appear").lower()
    if mode not in ("appear", "gone"):
        raise DesktopError("只能等窗口出现或消失")
    key = match.lower()
    end = time.time() + timeout
    while True:
        hit = ""
        for _hwnd, title in _visible_windows():
            if key in title.lower():
                hit = title
                break
        if mode == "appear" and hit:
            return {"found": True, "title": hit, "text": hit}
        if mode == "gone" and not hit:
            return {"found": True, "title": "", "text": ""}
        if time.time() >= end:
            return {"found": False, "title": hit,
                    "text": "等超时了" if mode == "appear" else "窗口还在"}
        time.sleep(0.2)


WIN_SHOT_PS = r'''
Add-Type -AssemblyName System.Drawing;
Add-Type -AssemblyName System.Windows.Forms;
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public struct DKRECT { public int Left; public int Top; public int Right; public int Bottom; }
public class DkWin {
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out DKRECT r);
}
"@;
$h = [IntPtr][int64]$env:DK_HWND;
$r = New-Object DKRECT;
[void][DkWin]::GetWindowRect($h, [ref]$r);
$w = $r.Right - $r.Left; $hh = $r.Bottom - $r.Top;
if ($w -le 0 -or $hh -le 0) { Write-Error 'window has no size'; exit 3 }
$bmp = New-Object System.Drawing.Bitmap $w, $hh;
$g = [System.Drawing.Graphics]::FromImage($bmp);
$dc = $g.GetHdc();
$ok = [DkWin]::PrintWindow($h, $dc, 2);
$g.ReleaseHdc($dc);
if (-not $ok) { $g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size); }
$bmp.Save($env:DK_SHOT, [System.Drawing.Imaging.ImageFormat]::Png);
$g.Dispose(); $bmp.Dispose();
'''


def win_shot(args):
    _require_windows()
    match = _need_str(args, "match", 200, required=False)
    hwnd = _find_hwnd(match)
    title = _window_title(hwnd)
    p = _abs_path((args or {}).get("path"))
    if not p.lower().endswith(".png"):
        p += ".png"
    parent = os.path.dirname(p)
    if not os.path.isdir(parent):
        raise DesktopError("要保存的文件夹不存在：%s" % parent)
    _run_ps(WIN_SHOT_PS, timeout=45, env_extra={"DK_HWND": str(int(hwnd)), "DK_SHOT": p})
    if not os.path.isfile(p):
        raise DesktopError("窗口截图没有保存成功")
    return {"path": p, "bytes": os.path.getsize(p), "title": title, "text": title}


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [
        ("biSize", wintypes.DWORD), ("biWidth", wintypes.LONG), ("biHeight", wintypes.LONG),
        ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
        ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", wintypes.LONG),
        ("biYPelsPerMeter", wintypes.LONG), ("biClrUsed", wintypes.DWORD),
        ("biClrImportant", wintypes.DWORD),
    ]


def _grab_bgra(x, y, w, h):
    u = _user32()
    g = ctypes.windll.gdi32
    g.CreateCompatibleDC.argtypes = [wintypes.HDC]
    g.CreateCompatibleDC.restype = wintypes.HDC
    g.CreateCompatibleBitmap.argtypes = [wintypes.HDC, ctypes.c_int, ctypes.c_int]
    g.CreateCompatibleBitmap.restype = wintypes.HBITMAP
    g.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
    g.SelectObject.restype = wintypes.HGDIOBJ
    g.BitBlt.argtypes = [wintypes.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                         wintypes.HDC, ctypes.c_int, ctypes.c_int, wintypes.DWORD]
    g.BitBlt.restype = wintypes.BOOL
    g.GetDIBits.argtypes = [wintypes.HDC, wintypes.HBITMAP, wintypes.UINT, wintypes.UINT,
                            ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT]
    g.GetDIBits.restype = ctypes.c_int
    g.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    g.DeleteDC.argtypes = [wintypes.HDC]
    hdc = u.GetDC(None)
    if not hdc:
        raise DesktopError("拿不到屏幕画布")
    mem = g.CreateCompatibleDC(hdc)
    bmp = g.CreateCompatibleBitmap(hdc, w, h)
    if not mem or not bmp:
        if bmp:
            g.DeleteObject(bmp)
        if mem:
            g.DeleteDC(mem)
        u.ReleaseDC(None, hdc)
        raise DesktopError("申请屏幕缓冲失败")
    old = g.SelectObject(mem, bmp)
    try:
        if not g.BitBlt(mem, 0, 0, w, h, hdc, x, y, 0x00CC0020):
            raise DesktopError("读屏幕失败")
        bi = BITMAPINFOHEADER()
        bi.biSize = ctypes.sizeof(BITMAPINFOHEADER)
        bi.biWidth = w
        bi.biHeight = -h
        bi.biPlanes = 1
        bi.biBitCount = 32
        bi.biCompression = 0
        buf = ctypes.create_string_buffer(w * h * 4)
        if not g.GetDIBits(mem, bmp, 0, h, ctypes.cast(buf, ctypes.c_void_p),
                           ctypes.cast(ctypes.byref(bi), ctypes.c_void_p), 0):
            raise DesktopError("读屏幕像素失败")
        return buf.raw
    finally:
        g.SelectObject(mem, old)
        g.DeleteObject(bmp)
        g.DeleteDC(mem)
        u.ReleaseDC(None, hdc)


def _parse_color(value):
    s = str(value or "").strip().lstrip("#")
    if len(s) != 6:
        raise DesktopError("颜色要写成 #RRGGBB")
    try:
        n = int(s, 16)
    except ValueError:
        raise DesktopError("颜色要写成 #RRGGBB")
    return (n >> 16) & 255, (n >> 8) & 255, n & 255


def find_color(args):
    x = _need_num(args, "x", -20000, 20000)
    y = _need_num(args, "y", -20000, 20000)
    w = _need_num(args, "w", 1, 4000)
    h = _need_num(args, "h", 1, 4000)
    if w * h > 4000000:
        raise DesktopError("找色区域太大了（最多 400 万像素）")
    tol = _opt_num(args, "tolerance", 0, 128)
    tr, tg, tb = _parse_color((args or {}).get("color"))
    data = _grab_bgra(x, y, w, h)
    count = 0
    first = None
    for yy in range(h):
        base = yy * w * 4
        for xx in range(w):
            i = base + xx * 4
            if (abs(data[i] - tb) <= tol and abs(data[i + 1] - tg) <= tol
                    and abs(data[i + 2] - tr) <= tol):
                count += 1
                if first is None:
                    first = (x + xx, y + yy)
    if first is None:
        return {"found": False, "count": 0, "text": ""}
    return {"found": True, "x": first[0], "y": first[1], "count": count,
            "text": "%d, %d" % first}


# ------------------------------------------------------------------ 文件进阶
def _src_dst(args, need_src=True):
    src = _abs_path((args or {}).get("src"), "src")
    dst = _abs_path((args or {}).get("dst"), "dst")
    if need_src and not os.path.exists(src):
        raise DesktopError("找不到源文件或文件夹：%s" % src)
    low_src = src.rstrip("\\/").lower()
    low_dst = dst.rstrip("\\/").lower()
    if low_src == low_dst:
        raise DesktopError("源和目标不能是同一个")
    if os.path.isdir(src) and low_dst.startswith(low_src + "\\"):
        raise DesktopError("不能把文件夹复制/移动到它自己里面")
    return src, dst


def file_copy(args):
    src, dst = _src_dst(args)
    overwrite = bool((args or {}).get("overwrite"))
    if os.path.isdir(dst):
        dst = os.path.join(dst, os.path.basename(src.rstrip("\\/")))
    parent = os.path.dirname(dst)
    if parent and not os.path.isdir(parent):
        raise DesktopError("目标文件夹不存在：%s" % parent)
    if os.path.exists(dst) and not overwrite:
        raise DesktopError("目标已存在：%s（要覆盖就把“覆盖”设为是）" % dst)
    try:
        if os.path.isdir(src):
            shutil.copytree(src, dst, dirs_exist_ok=overwrite)
        else:
            shutil.copy2(src, dst)
    except OSError as e:
        raise DesktopError("复制失败：%s" % e)
    return {"src": src, "dst": dst}


def file_move(args):
    src, dst = _src_dst(args)
    overwrite = bool((args or {}).get("overwrite"))
    if os.path.isdir(dst):
        dst = os.path.join(dst, os.path.basename(src.rstrip("\\/")))
    parent = os.path.dirname(dst)
    if parent and not os.path.isdir(parent):
        raise DesktopError("目标文件夹不存在：%s" % parent)
    if os.path.exists(dst):
        if not overwrite:
            raise DesktopError("目标已存在：%s（要覆盖就把“覆盖”设为是）" % dst)
        if os.path.isdir(dst):
            raise DesktopError("目标是个文件夹，不能这样覆盖")
        os.remove(dst)
    try:
        shutil.move(src, dst)
    except OSError as e:
        raise DesktopError("移动失败：%s" % e)
    return {"src": src, "dst": dst}


def file_find(args):
    root = _abs_path((args or {}).get("path"))
    if not os.path.isdir(root):
        raise DesktopError("这个文件夹不存在：%s" % root)
    pattern = _need_str(args, "pattern", 100)
    key = pattern.lower()
    base_depth = root.rstrip("\\/").count(os.sep)
    found = []
    try:
        for dirpath, dirnames, filenames in os.walk(root):
            if dirpath.count(os.sep) - base_depth >= 6:
                dirnames[:] = []
            for name in filenames:
                if key in name.lower():
                    found.append(os.path.join(dirpath, name))
                    if len(found) >= MAX_FIND:
                        break
            if len(found) >= MAX_FIND:
                break
    except OSError as e:
        raise DesktopError("搜索失败：%s" % e)
    found.sort()
    return {"count": len(found), "text": "\n".join(found)}


def _human_size(n):
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return ("%.0f %s" % (n, unit)) if unit == "B" else ("%.1f %s" % (n, unit))
        n /= 1024.0


def file_info(args):
    p = _abs_path((args or {}).get("path"))
    if not os.path.exists(p):
        raise DesktopError("找不到这个文件或文件夹：%s" % p)
    st = os.stat(p)
    is_dir = os.path.isdir(p)
    mtime = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(st.st_mtime))
    if is_dir:
        text = "文件夹\n修改时间 %s" % mtime
        size = 0
    else:
        size = int(st.st_size)
        text = "%s\n修改时间 %s" % (_human_size(size), mtime)
    return {"size": size, "mtime": mtime, "isdir": is_dir, "text": text}


def zip_make(args):
    src = _abs_path((args or {}).get("src"), "src")
    dst = _abs_path((args or {}).get("dst"), "dst")
    if not os.path.exists(src):
        raise DesktopError("找不到源文件或文件夹：%s" % src)
    if src.rstrip("\\/").lower() == dst.rstrip("\\/").lower():
        raise DesktopError("源和目标不能是同一个")
    if not dst.lower().endswith(".zip"):
        dst += ".zip"
    if os.path.exists(dst):
        raise DesktopError("压缩包已存在：%s" % dst)
    parent = os.path.dirname(dst)
    if parent and not os.path.isdir(parent):
        raise DesktopError("目标文件夹不存在：%s" % parent)
    base = os.path.dirname(src.rstrip("\\/"))
    dst_key = os.path.normcase(os.path.abspath(dst))
    count = 0
    try:
        with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:
            if os.path.isdir(src):
                for root, _dirs, files in os.walk(src):
                    for name in files:
                        full = os.path.join(root, name)
                        if os.path.normcase(os.path.abspath(full)) == dst_key:
                            continue
                        z.write(full, os.path.relpath(full, base))
                        count += 1
                        if count > 20000:
                            raise DesktopError("文件太多了（最多 2 万个）")
            else:
                z.write(src, os.path.basename(src))
                count = 1
    except DesktopError:
        _quiet_remove(dst)
        raise
    except (OSError, zipfile.BadZipFile) as e:
        _quiet_remove(dst)
        raise DesktopError("压缩失败：%s" % e)
    return {"path": dst, "files": count, "text": dst}


def _quiet_remove(p):
    try:
        if os.path.isfile(p):
            os.remove(p)
    except OSError:
        pass


def zip_extract(args):
    src, dst = _src_dst(args)
    if not os.path.isfile(src):
        raise DesktopError("这不是压缩包：%s" % src)
    os.makedirs(dst, exist_ok=True)
    root = os.path.normpath(dst)
    total = 0
    count = 0
    try:
        with zipfile.ZipFile(src) as z:
            for info in z.infolist():
                count += 1
                total += info.file_size
                if count > 20000:
                    raise DesktopError("压缩包里文件太多了")
                if total > 1024 * 1024 * 1024:
                    raise DesktopError("解压后太大了（超过 1 GB）")
                target = os.path.normpath(os.path.join(root, info.filename))
                if target != root and not target.lower().startswith(root.lower() + os.sep):
                    raise DesktopError("压缩包里有不安全的路径：%s" % info.filename)
                if info.is_dir():
                    os.makedirs(target, exist_ok=True)
                    continue
                os.makedirs(os.path.dirname(target), exist_ok=True)
                with z.open(info) as fsrc, open(target, "wb") as fdst:
                    shutil.copyfileobj(fsrc, fdst, 65536)
    except zipfile.BadZipFile:
        raise DesktopError("这个压缩包坏了或不是 zip：%s" % src)
    except OSError as e:
        raise DesktopError("解压失败：%s" % e)
    return {"path": root, "files": count, "text": root}


def download(args):
    _require_windows()
    url = _need_str(args, "url", 2000)
    if not url.lower().startswith(("http://", "https://")):
        raise DesktopError("只能下载 http:// 或 https:// 网址")
    p = _abs_path((args or {}).get("path"))
    overwrite = bool((args or {}).get("overwrite"))
    parent = os.path.dirname(p)
    if parent and not os.path.isdir(parent):
        raise DesktopError("要保存的文件夹不存在：%s" % parent)
    if os.path.exists(p) and not overwrite:
        raise DesktopError("文件已存在：%s（要覆盖就把“覆盖”设为是）" % p)
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) DailyKit/1.0",
    })
    total = 0
    try:
        with urllib.request.urlopen(req, timeout=30) as r, open(p, "wb") as f:
            while True:
                chunk = r.read(65536)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_DOWNLOAD:
                    raise DesktopError("文件太大了（最多 50 MB）")
                f.write(chunk)
    except urllib.error.HTTPError as e:
        _quiet_remove(p)
        raise DesktopError("下载失败：网址返回 %d" % e.code)
    except urllib.error.URLError as e:
        _quiet_remove(p)
        raise DesktopError("下载失败：%s" % e.reason)
    except DesktopError:
        _quiet_remove(p)
        raise
    except OSError as e:
        _quiet_remove(p)
        raise DesktopError("下载失败：%s" % e)
    return {"path": p, "bytes": total, "text": p}


# ------------------------------------------------------------------ 进程 / 系统
class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD),
        ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t),
    ]


def _proc_handles():
    k = _kernel32()
    k.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    k.OpenProcess.restype = wintypes.HANDLE
    k.CloseHandle.argtypes = [wintypes.HANDLE]
    k.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD,
                                             wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    k.QueryFullProcessImageNameW.restype = wintypes.BOOL
    k.K32GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
    k.K32GetProcessMemoryInfo.restype = wintypes.BOOL
    return k


def _proc_info(pid):
    k = _proc_handles()
    h = k.OpenProcess(0x1410, False, int(pid))
    if not h:
        return "", None
    name = ""
    mem = None
    try:
        buf = ctypes.create_unicode_buffer(1024)
        n = wintypes.DWORD(1024)
        if k.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)):
            name = os.path.basename(buf.value)
        pmc = PROCESS_MEMORY_COUNTERS()
        pmc.cb = ctypes.sizeof(pmc)
        if k.K32GetProcessMemoryInfo(h, ctypes.cast(ctypes.byref(pmc), ctypes.c_void_p), pmc.cb):
            mem = int(pmc.WorkingSetSize) // 1048576
    finally:
        k.CloseHandle(h)
    return name, mem


def _all_pids():
    psapi = ctypes.windll.psapi
    psapi.EnumProcesses.argtypes = [ctypes.POINTER(wintypes.DWORD), wintypes.DWORD,
                                    ctypes.POINTER(wintypes.DWORD)]
    psapi.EnumProcesses.restype = wintypes.BOOL
    arr = (wintypes.DWORD * 4096)()
    need = wintypes.DWORD()
    if not psapi.EnumProcesses(arr, ctypes.sizeof(arr), ctypes.byref(need)):
        raise DesktopError("读不到进程列表")
    n = need.value // ctypes.sizeof(wintypes.DWORD)
    return [int(arr[i]) for i in range(min(n, 4096)) if arr[i]]


def proc_list(args):
    _require_windows()
    key = str((args or {}).get("filter") or "").strip().lower()
    rows = []
    for pid in _all_pids():
        name, mem = _proc_info(pid)
        if not name:
            continue
        if key and key not in name.lower():
            continue
        rows.append((mem or 0, name, pid))
    rows.sort(reverse=True)
    rows = rows[:120]
    lines = []
    for mem, name, pid in rows:
        lines.append("%s (%d)%s" % (name, pid, ("  %d MB" % mem) if mem else ""))
    return {"count": len(lines), "text": "\n".join(lines)}


_CRIT_PROC = {
    "explorer.exe", "csrss.exe", "winlogon.exe", "services.exe", "lsass.exe", "smss.exe",
    "wininit.exe", "svchost.exe", "dwm.exe", "system", "registry", "memory compression",
    "fontdrvhost.exe", "lsaiso.exe", "sihost.exe", "taskhostw.exe",
}


def proc_kill(args):
    _require_windows()
    name = _need_str(args, "name", 100).lower()
    if name in _CRIT_PROC:
        raise DesktopError("这个进程是系统必需的，不能结束：%s" % name)
    me = os.getpid()
    k = _kernel32()
    k.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    k.OpenProcess.restype = wintypes.HANDLE
    k.TerminateProcess.argtypes = [wintypes.HANDLE, wintypes.UINT]
    k.TerminateProcess.restype = wintypes.BOOL
    k.CloseHandle.argtypes = [wintypes.HANDLE]
    targets = []
    for pid in _all_pids():
        if pid == me:
            continue
        pname, _mem = _proc_info(pid)
        if pname.lower() == name:
            targets.append(pid)
    if not targets:
        raise DesktopError("没找到进程：%s" % name)
    killed = 0
    for pid in targets:
        h = k.OpenProcess(0x0001, False, pid)
        if not h:
            continue
        try:
            if k.TerminateProcess(h, 1):
                killed += 1
        finally:
            k.CloseHandle(h)
    if not killed:
        raise DesktopError("结束进程失败（可能需要管理员权限）")
    return {"name": name, "killed": killed}


def run_cmd(args):
    _require_windows()
    cmd = _need_str(args, "cmd", 2000)
    timeout = _opt_num(args, "timeout", 1, 60, 15)
    try:
        r = subprocess.run(["cmd", "/d", "/s", "/c", cmd], capture_output=True,
                           timeout=timeout, creationflags=0x08000000)
    except subprocess.TimeoutExpired:
        raise DesktopError("命令超过 %d 秒还没结束，已放弃" % timeout)
    except OSError as e:
        raise DesktopError("命令运行失败：%s" % e)
    raw = (r.stdout or b"") + (r.stderr or b"")
    text = None
    for enc in ("utf-8", "gbk"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = raw.decode("utf-8", "replace")
    if len(text) > MAX_CMD_OUT:
        text = text[:MAX_CMD_OUT] + "\n…（输出太长，已截断）"
    return {"code": r.returncode, "text": text}


def _ft(ft):
    return (int(ft.dwHighDateTime) << 32) | int(ft.dwLowDateTime)


def perf(_args=None):
    _require_windows()
    k = _kernel32()

    class FILETIME(ctypes.Structure):
        _fields_ = [("dwLowDateTime", wintypes.DWORD), ("dwHighDateTime", wintypes.DWORD)]

    idle, kern, user = FILETIME(), FILETIME(), FILETIME()
    k.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kern), ctypes.byref(user))
    i1, k1, u1 = _ft(idle), _ft(kern), _ft(user)
    time.sleep(0.25)
    k.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kern), ctypes.byref(user))
    i2, k2, u2 = _ft(idle), _ft(kern), _ft(user)
    total = (k2 - k1) + (u2 - u1)
    busy = total - (i2 - i1)
    cpu = 0 if total <= 0 else int(round(100.0 * busy / total))
    m = MEMORYSTATUSEX()
    m.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
    if not k.GlobalMemoryStatusEx(ctypes.byref(m)):
        raise DesktopError("读不到内存信息")
    text = "CPU %d%%，内存 %d%%（%.1f / %.1f GB）" % (
        cpu, m.dwMemoryLoad, (m.ullTotalPhys - m.ullAvailPhys) / 1073741824.0,
        m.ullTotalPhys / 1073741824.0)
    return {"cpu": cpu, "mem": int(m.dwMemoryLoad), "text": text}


def display_info(_args=None):
    u = _user32()
    u.SetProcessDPIAware()
    count = int(u.GetSystemMetrics(80))
    w = int(u.GetSystemMetrics(0))
    h = int(u.GetSystemMetrics(1))
    vw = int(u.GetSystemMetrics(78))
    vh = int(u.GetSystemMetrics(79))
    dpi = 96
    try:
        dpi = int(ctypes.windll.user32.GetDpiForSystem())
    except Exception:
        pass
    scale = int(round(dpi * 100.0 / 96.0))
    text = "%d 块屏，主屏 %d×%d，缩放 %d%%" % (count, w, h, scale)
    if vw != w or vh != h:
        text += "，虚拟桌面 %d×%d" % (vw, vh)
    return {"count": count, "w": w, "h": h, "scale": scale, "text": text}


def play_sound(args):
    _require_windows()
    p = _abs_path((args or {}).get("path"))
    if not os.path.isfile(p):
        raise DesktopError("找不到这个声音文件：%s" % p)
    if not p.lower().endswith(".wav"):
        raise DesktopError("只支持 .wav 文件")
    try:
        import winsound
        winsound.PlaySound(p, winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT)
    except Exception as e:
        raise DesktopError("放不出来：%s" % e)
    return {"path": p}


def msgbox(args):
    _require_windows()
    text = _need_str(args, "text", 1000)
    title = str((args or {}).get("title") or "日常工坊").strip()[:80] or "日常工坊"
    kind = str((args or {}).get("kind") or "info").lower()
    flags = {"info": 0x40, "warn": 0x30, "error": 0x10, "yesno": 0x04}.get(kind)
    if flags is None:
        raise DesktopError("不认识的弹窗样式：%s" % kind)
    u = _user32()
    u.MessageBoxW.argtypes = [wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.UINT]
    u.MessageBoxW.restype = ctypes.c_int
    rc = int(u.MessageBoxW(None, text, title, flags | 0x40000))
    names = {1: "确定", 2: "取消", 4: "重试", 5: "忽略", 6: "是", 7: "否"}
    return {"button": names.get(rc, str(rc))}


# ------------------------------------------------------------------ 输入扩展
def mouse_down(args):
    u = _user32()
    _check_failsafe()
    btn = str((args or {}).get("button") or "left").lower()
    if btn not in _MOUSE_BUTTONS:
        raise DesktopError("不认识的鼠标键：%s" % btn)
    with _lock:
        u.mouse_event(_MOUSE_BUTTONS[btn][0], 0, 0, 0, 0)
    return {"button": btn}


def mouse_up(args):
    u = _user32()
    btn = str((args or {}).get("button") or "left").lower()
    if btn not in _MOUSE_BUTTONS:
        raise DesktopError("不认识的鼠标键：%s" % btn)
    with _lock:
        u.mouse_event(_MOUSE_BUTTONS[btn][1], 0, 0, 0, 0)
    return {"button": btn}


def key_down(args):
    u = _user32()
    _check_failsafe()
    key = _need_str(args, "key", 40)
    vk, ext = _vk_of(key)
    with _lock:
        u.keybd_event(vk, 0, _KEYEVENTF_EXTENDEDKEY if ext else 0, 0)
    return {"key": key}


def key_up(args):
    u = _user32()
    key = _need_str(args, "key", 40)
    vk, ext = _vk_of(key)
    with _lock:
        u.keybd_event(vk, 0, (_KEYEVENTF_EXTENDEDKEY if ext else 0) | _KEYEVENTF_KEYUP, 0)
    return {"key": key}


# ------------------------------------------------------------------ 网络扩展
def http_post(args):
    _require_windows()
    url = _need_str(args, "url", 2000)
    if not url.lower().startswith(("http://", "https://")):
        raise DesktopError("只能访问 http:// 或 https:// 网址")
    body = str((args or {}).get("body") or "")
    if len(body) > MAX_HTTP:
        raise DesktopError("请求内容太长了")
    ctype = str((args or {}).get("content_type") or "application/json; charset=utf-8")[:120]
    req = urllib.request.Request(
        url, data=body.encode("utf-8"), method="POST",
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) DailyKit/1.0",
                 "Content-Type": ctype})
    return _http_read(req)


def port_test(args):
    host = _need_str(args, "host", 200)
    port = _need_num(args, "port", 1, 65535)
    t0 = time.time()
    try:
        with socket.create_connection((host, port), timeout=2.0):
            ok = True
    except OSError:
        ok = False
    ms = int((time.time() - t0) * 1000)
    return {"open": ok, "ms": ms, "text": ("通，%d 毫秒" % ms) if ok else "不通"}


def wifi_ssid(_args=None):
    _require_windows()
    try:
        r = subprocess.run(["netsh", "wlan", "show", "interfaces"], capture_output=True,
                           timeout=10, creationflags=0x08000000)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise DesktopError("读不到 Wi-Fi 信息：%s" % e)
    raw = (r.stdout or b"") + (r.stderr or b"")
    text = None
    for enc in ("utf-8", "gbk"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = raw.decode("utf-8", "replace")
    m = re.search(r"(?m)^\s*SSID\s*:\s*(.+?)\s*$", text)
    if not m:
        raise DesktopError("没连 Wi-Fi（可能用的是网线）")
    return {"text": m.group(1)}


# ------------------------------------------------------------------ 分发
_HANDLERS = {
    "open": open_target,
    "launch": launch,
    "mouse_move": mouse_move,
    "mouse_click": mouse_click,
    "mouse_drag": mouse_drag,
    "mouse_scroll": mouse_scroll,
    "key": key_combo,
    "type": type_text,
    "volume": volume,
    "clip_set": clip_set,
    "clip_get": clip_get,
    "screen_size": screen_size,
    "cursor_pos": cursor_pos,
    "win_list": win_list,
    "win_active": win_active,
    "win_do": win_do,
    "screenshot": screenshot,
    "pixel": pixel,
    "sysinfo": sysinfo,
    "battery": battery,
    "special_dir": special_dir,
    "beep": beep,
    "speak": speak,
    "lock": lock,
    "file_read": file_read,
    "file_write": file_write,
    "file_list": file_list,
    "file_exists": file_exists,
    "folder_create": folder_create,
    "recycle": recycle,
    "http_get": http_get,
    "win_geom": win_geom,
    "win_move": win_move,
    "win_top": win_top,
    "win_click": win_click,
    "win_wait": win_wait,
    "win_shot": win_shot,
    "find_color": find_color,
    "file_copy": file_copy,
    "file_move": file_move,
    "file_find": file_find,
    "file_info": file_info,
    "zip_make": zip_make,
    "zip_extract": zip_extract,
    "download": download,
    "proc_list": proc_list,
    "proc_kill": proc_kill,
    "run_cmd": run_cmd,
    "perf": perf,
    "display_info": display_info,
    "play_sound": play_sound,
    "msgbox": msgbox,
    "mouse_down": mouse_down,
    "mouse_up": mouse_up,
    "key_down": key_down,
    "key_up": key_up,
    "http_post": http_post,
    "port_test": port_test,
    "wifi_ssid": wifi_ssid,
}


def run(cmd, args=None):
    fn = _HANDLERS.get(str(cmd or "").lower())
    if not fn:
        raise DesktopError("未知的电脑操作：%s" % cmd)
    if args is None:
        args = {}
    if not isinstance(args, dict):
        raise DesktopError("参数格式不对")
    return fn(args) or {}
