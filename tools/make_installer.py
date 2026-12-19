# -*- coding: utf-8 -*-
"""打包安装程序：payload.zip + setup.cs -> DailyKit-Setup-<ver>.exe"""
import os, re, shutil, subprocess, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = r"E:\日常工坊"
OUT = os.path.join(ROOT, "_dist")
BUILD = os.path.join(ROOT, "_build")
SKIP_TOP = {"data", "docs", "__pycache__", "_dist", "_build"}
EXCLUDE = {"core/personal_updates.py"}
VERSION = "1.0.0"

os.makedirs(OUT, exist_ok=True)
os.makedirs(BUILD, exist_ok=True)
payload = os.path.join(BUILD, "payload.zip")
if os.path.exists(payload):
    os.remove(payload)

files = []
for r, dirs, names in os.walk(SRC):
    rel = os.path.relpath(r, SRC)
    if rel == ".":
        dirs[:] = [d for d in dirs if d not in SKIP_TOP]
    dirs[:] = [d for d in dirs if d not in ("__pycache__", "_dist", "_build")]
    for n in names:
        if n.endswith(".tmp") or n.endswith(".log"):
            continue
        p = os.path.join(r, n)
        relp = os.path.relpath(p, SRC).replace("\\", "/")
        if relp in EXCLUDE:
            continue
        files.append((p, relp))

with zipfile.ZipFile(payload, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as z:
    for p, relp in files:
        z.write(p, relp)
print("payload: %d files, %.1f MB" % (len(files), os.path.getsize(payload) / 1048576.0))

setup_exe = os.path.join(OUT, "DailyKit-Setup-%s.exe" % VERSION)
build_exe = os.path.join(os.environ.get("TEMP", BUILD), "DailyKit-Setup-%s.exe" % VERSION)
for f in (setup_exe, build_exe):
    for _ in range(3):
        try:
            if os.path.exists(f):
                os.remove(f)
            break
        except OSError:
            import time as _t
            _t.sleep(1)

csc = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe")
if not os.path.exists(csc):
    csc = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Microsoft.NET", "Framework", "v4.0.30319", "csc.exe")

cmd = [
    csc, "/nologo", "/target:exe", "/platform:anycpu", "/optimize+",
    "/out:" + build_exe,
    "/win32icon:" + os.path.join(ROOT, "launcher", "app.ico"),
    "/resource:" + payload + ",payload.zip",
    "/r:System.dll", "/r:System.Core.dll", "/r:System.Drawing.dll",
    "/r:System.Windows.Forms.dll",
    "/r:System.IO.Compression.dll", "/r:System.IO.Compression.FileSystem.dll",
    os.path.join(ROOT, "installer", "setup.cs"),
]
r = subprocess.run(cmd, capture_output=True, text=True, cwd=os.environ.get("TEMP", BUILD))
print("csc rc =", r.returncode)
if r.stdout.strip():
    print(r.stdout[:2000])
if r.stderr.strip():
    print(r.stderr[:2000])
if r.returncode == 0 and os.path.exists(build_exe):
    import time as _t
    ok = False
    for i in range(5):
        try:
            shutil.copyfile(build_exe, setup_exe)
            ok = True
            break
        except Exception as e:
            print("copy retry", i, e)
            _t.sleep(1.5)
    if ok:
        print("OK  %s  %.1f MB" % (setup_exe, os.path.getsize(setup_exe) / 1048576.0))
    else:
        print("BUILT at temp:", build_exe, "but copy failed")
else:
    print("FAILED")
