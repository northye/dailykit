# -*- coding: utf-8 -*-
"""DailyKit 组件安装器：下载 ffmpeg/ffprobe 与内置 Python（只在缺组件时需要跑一次）。

用法：python tools/setup_runtime.py
优先使用国内 npm / npmmirror 镜像（快），失败再回退官方源。
"""
import os
import shutil
import sys
import tarfile
import tempfile
import time
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BIN = os.path.join(ROOT, "bin")
RUNTIME = os.path.join(ROOT, "runtime")
UA = {"User-Agent": "Mozilla/5.0 DailyKit"}

NPM_MIRRORS = [
    "https://mirrors.cloud.tencent.com/npm/",
    "https://registry.npmmirror.com/",
    "https://registry.npmmirror.org/",
]

FFMPEG_NPM = [
    ("@ffmpeg-installer/win32-x64", "win32-x64-4.1.0.tgz", "ffmpeg.exe"),
    ("@ffprobe-installer/win32-x64", "win32-x64-4.1.0.tgz", "ffprobe.exe"),
]
FFMPEG_ZIP = [
    "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip",
]
PY_URLS = [
    "https://registry.npmmirror.com/-/binary/python/3.12.10/python-3.12.10-embed-amd64.zip",
    "https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip",
]


def log(*a):
    print(*a, flush=True)


def download(url, dest, label, tries=1):
    req = urllib.request.Request(url, headers=UA)
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as f:
        total = int(r.headers.get("Content-Length") or 0)
        got = 0
        while True:
            chunk = r.read(262144)
            if not chunk:
                break
            f.write(chunk)
            got += len(chunk)
    log("  [%s] %.1f MB / %.0fs" % (label, got / 1048576.0, time.time() - t0))
    return dest


def fetch(urls, dest, label):
    for u in urls:
        try:
            log("[%s] 下载 %s" % (label, u))
            return download(u, dest, label)
        except Exception as e:
            log("  失败: %s" % e)
    return None


def setup_ffmpeg():
    need = [x for x in ("ffmpeg.exe", "ffprobe.exe") if not os.path.exists(os.path.join(BIN, "ffmpeg.exe" if x == "ffmpeg.exe" else "ffprobe.exe"))]
    if not need:
        log("[ffmpeg] 已存在，跳过")
        return True
    os.makedirs(BIN, exist_ok=True)
    for pkg, tgz, exe in FFMPEG_NPM:
        out = os.path.join(BIN, exe)
        if os.path.exists(out):
            continue
        tmp = os.path.join(tempfile.gettempdir(), tgz)
        ok = False
        for mirror in NPM_MIRRORS:
            try:
                download(mirror + pkg + "/-/" + tgz, tmp, exe)
                ok = True
                break
            except Exception as e:
                log("  镜像失败 %s: %s" % (mirror, e))
        if not ok:
            continue
        with tarfile.open(tmp, "r:gz") as tf:
            for m in tf.getmembers():
                if os.path.basename(m.name).lower() == exe:
                    with tf.extractfile(m) as src, open(out, "wb") as f:
                        shutil.copyfileobj(src, f)
                    log("[ffmpeg] 解出 %s" % out)
                    break
        try:
            os.remove(tmp)
        except OSError:
            pass
    if os.path.exists(os.path.join(BIN, "ffmpeg.exe")):
        return True
    log("[ffmpeg] 镜像都失败，改用官方压缩包（较慢）")
    tmp = os.path.join(tempfile.gettempdir(), "dailykit_ffmpeg.zip")
    if not fetch(FFMPEG_ZIP, tmp, "ffmpeg"):
        return False
    with zipfile.ZipFile(tmp) as z:
        for info in z.infolist():
            low = info.filename.lower()
            if low.endswith("/bin/ffmpeg.exe") or low.endswith("/bin/ffprobe.exe"):
                with z.open(info) as src, open(os.path.join(BIN, os.path.basename(info.filename)), "wb") as f:
                    shutil.copyfileobj(src, f)
    return os.path.exists(os.path.join(BIN, "ffmpeg.exe"))


def setup_python():
    exe = os.path.join(RUNTIME, "python", "python.exe")
    if os.path.exists(exe):
        log("[python] 已存在，跳过")
        return True
    tmp = os.path.join(tempfile.gettempdir(), "dailykit_py.zip")
    if not fetch(PY_URLS, tmp, "python"):
        return False
    dst = os.path.join(RUNTIME, "python")
    os.makedirs(dst, exist_ok=True)
    with zipfile.ZipFile(tmp) as z:
        z.extractall(dst)
    for p in os.listdir(dst):
        if p.endswith("._pth"):
            with open(os.path.join(dst, p), "w", encoding="utf-8") as f:
                f.write("python312.zip\n.\nimport site\n")
    try:
        os.remove(tmp)
    except OSError:
        pass
    log("[python] 已解压到 %s" % dst)
    return os.path.exists(exe)


if __name__ == "__main__":
    ok1 = setup_ffmpeg()
    ok2 = setup_python()
    log("DONE ffmpeg=%s python=%s" % (ok1, ok2))
    sys.exit(0 if (ok1 and ok2) else 1)
