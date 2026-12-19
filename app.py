#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""DailyKit 日常工坊 —— 本地服务（仅绑定 127.0.0.1）。"""
import hashlib
import json
import mimetypes
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import uuid
import webbrowser
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)

from core import autoclick, capabilities, daybook, desktop, events, ffmpeg, launcher, lunar, plugins, projects, store, video_ops  # noqa: E402

try:
    from core import personal_updates  # 自用扩展；分享包里没有这个文件
except Exception:
    personal_updates = None

WEB = os.path.join(ROOT, "web")
DATA = os.path.join(ROOT, "data")
THUMBS = os.path.join(DATA, "thumbs")
os.makedirs(DATA, exist_ok=True)
os.makedirs(THUMBS, exist_ok=True)

for _t, _e in (("text/javascript", ".js"), ("text/css", ".css"), ("image/svg+xml", ".svg"),
               ("font/woff2", ".woff2"), ("application/json", ".json"), ("text/html", ".html")):
    mimetypes.add_type(_t, _e)

import tempfile
import zipfile

VERSION = "1.0.0"
BUILD_DATE = "2026-11-21"
VIDEO_EXT = sorted(video_ops.VIDEO_EXT)
CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0


# --------------------------------------------------------------------------- jobs
class Job(object):
    def __init__(self, jid, jtype, title, params):
        self.id = jid
        self.type = jtype
        self.title = title
        self.params = params or {}
        self.status = "queued"
        self.progress = 0.0
        self.message = "排队中"
        self.logs = []
        self.outputs = []
        self.error = ""
        self.proc = None
        self.speed = ""
        self.cancelled = False
        self.startedAt = None
        self.endedAt = None

    def log(self, s):
        line = "[%s] %s" % (time.strftime("%H:%M:%S"), str(s)[:2000])
        self.logs.append(line)
        del self.logs[:-200]

    def set_progress(self, pct, msg=None):
        try:
            self.progress = max(0.0, min(100.0, float(pct)))
        except Exception:
            return
        if msg:
            self.message = msg

    def cancel(self):
        self.cancelled = True
        p = self.proc
        if p is not None:
            try:
                p.kill()
            except Exception:
                pass

    def to_dict(self):
        return {
            "id": self.id, "type": self.type, "title": self.title, "status": self.status,
            "progress": round(self.progress, 2), "message": self.message,
            "outputs": self.outputs, "error": self.error, "logs": self.logs[-60:],
            "startedAt": self.startedAt, "endedAt": self.endedAt, "speed": self.speed or "",
        }


JOBS = OrderedDict()
JOBS_LOCK = threading.Lock()
SEM = threading.Semaphore(2)


def _run_job(job):
    with SEM:
        if job.cancelled:
            job.status = "cancelled"
            job.message = "已取消"
            return
        job.status = "running"
        job.startedAt = time.time()
        job.message = "处理中"
        job.log("任务开始")
        try:
            outs = RUNNERS[job.type](job)
            job.outputs = [o for o in (outs or []) if o]
            if job.cancelled:
                job.status = "cancelled"
                job.message = "已取消"
            else:
                job.status = "done"
                job.progress = 100.0
                job.message = "完成"
                job.log("任务完成")
        except ffmpeg.Cancelled:
            job.status = "cancelled"
            job.message = "已取消"
        except Exception as e:
            job.status = "error"
            job.error = str(e)
            job.message = "失败"
            job.log("错误: %s" % e)
        finally:
            job.endedAt = time.time()
            job.proc = None


def _job_video(kind):
    def runner(job):
        return getattr(video_ops, kind)(job, job.params)
    return runner


def _runner_chain(job):
    cid = job.params.get("chainId")
    chain = None
    for c in store.load().get("chains") or []:
        if c.get("id") == cid:
            chain = c
            break
    if chain is None:
        chain = job.params.get("chain") or {}
    if not chain:
        raise RuntimeError("找不到这条启动链")
    launcher.run_chain(chain, job.log)
    return []


RUNNERS = {
    "volume": _job_video("volume"),
    "split": _job_video("split"),
    "insert": _job_video("insert"),
    "frame": _job_video("export_frame"),
    "timeline": _job_video("export_timeline"),
    "chain": _runner_chain,
}


def create_job(jtype, params, title=None):
    if jtype not in RUNNERS:
        raise ValueError("未知任务类型")
    jid = uuid.uuid4().hex[:12]
    t = title or {"volume": "调整音量", "split": "剪成两段", "insert": "插入视频",
                  "frame": "导出当前帧", "timeline": "导出带字幕成片",
                  "chain": "运行启动链"}.get(jtype, jtype)
    job = Job(jid, jtype, t, params)
    with JOBS_LOCK:
        JOBS[jid] = job
        while len(JOBS) > 40:
            JOBS.popitem(last=False)
    threading.Thread(target=_run_job, args=(job,), daemon=True).start()
    return job


# --------------------------------------------------------------------------- fs helpers
SKIP_DIRS = {"$recycle.bin", "system volume information", "windows", "程序文件"}


def list_drives():
    out = []
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        p = ch + ":\\"
        if os.path.exists(p):
            out.append({"name": p, "path": p})
    return out


def list_dir(path, filt="all"):
    path = os.path.abspath(path or "")
    if not path or not os.path.isdir(path):
        path = os.path.expanduser("~")
    dirs, files = [], []
    try:
        with os.scandir(path) as it:
            for e in it:
                try:
                    if e.is_dir(follow_symlinks=False):
                        dirs.append({"name": e.name, "path": e.path})
                    elif e.is_file(follow_symlinks=False):
                        ext = os.path.splitext(e.name)[1].lower()
                        if filt in ("video", "media") and ext not in video_ops.VIDEO_EXT:
                            continue
                        if filt == "image" and ext not in daybook.IMG_EXT:
                            continue
                        if filt == "font" and ext not in (".ttf", ".otf", ".woff", ".woff2"):
                            continue
                        st = e.stat()
                        files.append({"name": e.name, "path": e.path, "size": st.st_size,
                                      "mtime": st.st_mtime, "ext": ext})
                except OSError:
                    continue
    except OSError as e:
        raise RuntimeError("无法读取目录: %s" % e)
    dirs.sort(key=lambda x: x["name"].lower())
    files.sort(key=lambda x: x["name"].lower())
    parent = os.path.dirname(path.rstrip("\\/")) or path
    if parent == path:
        parent = ""
    return {"path": path, "parent": parent, "dirs": dirs[:600], "files": files[:1500],
            "drives": list_drives()}


def _thumb_path(path, t, width):
    try:
        mt = os.path.getmtime(path)
    except OSError:
        mt = 0
    key = hashlib.md5(("%s|%s|%.3f|%d" % (path, mt, t, width)).encode("utf-8", "ignore")).hexdigest()
    return os.path.join(THUMBS, key + ".jpg")


# --------------------------------------------------------------------------- autostart
PORT = 0
STARTUP_NAME = "日常工坊 DailyKit.lnk"


def startup_lnk():
    base_dir = os.path.join(os.environ.get("APPDATA", ""), "Microsoft", "Windows",
                            "Start Menu", "Programs", "Startup")
    return os.path.join(base_dir, STARTUP_NAME)


def autostart_target():
    exe = os.path.join(ROOT, "DailyKit.exe")
    if os.path.exists(exe):
        return exe, "--boot"
    return os.path.join(ROOT, "启动.bat"), ""


def autostart_state():
    lnk = startup_lnk()
    return {"on": os.path.exists(lnk), "lnk": lnk,
            "target": autostart_target()[0]}


def set_autostart(on):
    lnk = startup_lnk()
    try:
        if not on:
            if os.path.exists(lnk):
                os.remove(lnk)
            return {"ok": True, "on": False}
        target, arguments = autostart_target()
        os.makedirs(os.path.dirname(lnk), exist_ok=True)
        script = ("$ErrorActionPreference = 'Stop'\r\n"
                  "$ws = New-Object -ComObject WScript.Shell\r\n"
                  "$s = $ws.CreateShortcut(\"%s\")\r\n"
                  "$s.TargetPath = \"%s\"\r\n"
                  "$s.Arguments = \"%s\"\r\n"
                  "$s.WorkingDirectory = \"%s\"\r\n"
                  "$s.IconLocation = \"%s\"\r\n"
                  "$s.Description = 'DailyKit'\r\n"
                  "$s.Save()\r\n") % (lnk, target, arguments, ROOT, target)
        ps1 = os.path.join(DATA, "_autostart.ps1")
        with open(ps1, "w", encoding="utf-8-sig") as f:
            f.write(script)
        try:
            r = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1],
                               capture_output=True, creationflags=CREATE_NO_WINDOW)
        finally:
            try:
                os.remove(ps1)
            except OSError:
                pass
        ok = os.path.exists(lnk)
        return {"ok": ok, "on": ok,
                "error": "" if ok else (r.stderr or b"").decode("utf-8", "ignore").strip()[:400]}
    except Exception as e:
        return {"ok": False, "on": False, "error": str(e)}


# --------------------------------------------------------------------------- http
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "DailyKit/1.0"

    def log_message(self, fmt, *args):
        pass

    # -- helpers ------------------------------------------------------------
    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionAbortedError):
            pass

    def require_local_json(self):
        """POST 接口只接受本机页面发来的 JSON，挡掉跨站表单。"""
        ctype = (self.headers.get("Content-Type") or "").lower()
        origin = self.headers.get("Origin") or ""
        ok_origins = ("http://127.0.0.1:%d" % PORT, "http://localhost:%d" % PORT) if PORT else ()
        if not ctype.startswith("application/json"):
            self.send_json({"error": "只接受 JSON 请求"}, 403)
            return False
        if origin and ok_origins and origin not in ok_origins:
            self.send_json({"error": "拒绝跨站请求"}, 403)
            return False
        return True

    def send_bytes(self, data, ctype, code=200):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionAbortedError):
            pass

    def body_json(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0:
            return {}
        raw = self.rfile.read(n)
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception:
            return {}

    def handle_backup_import(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0 or n > 2 * 1024 * 1024 * 1024:
            return self.send_json({"error": "文件为空或过大"}, 400)
        tmp = os.path.join(tempfile.gettempdir(), "dailykit-restore-%d.zip" % int(time.time()))
        got = 0
        try:
            with open(tmp, "wb") as f:
                while got < n:
                    chunk = self.rfile.read(min(1 << 20, n - got))
                    if not chunk:
                        break
                    f.write(chunk)
                    got += len(chunk)
            r = restore_backup(tmp)
        except Exception as e:
            r = {"ok": False, "error": str(e)}
        finally:
            try:
                os.remove(tmp)
            except OSError:
                pass
        return self.send_json(r, 200 if r.get("ok") else 400)

    def handle_upload(self, q):
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0 or n > 4 * 1024 * 1024 * 1024:
            return self.send_json({"error": "文件为空或超过 4GB"}, 400)
        name = urllib.parse.unquote(self.headers.get("X-Filename") or q.get("name") or "file.bin")
        kind = q.get("kind") or "tier"
        try:
            target = daybook.asset_target(kind, name)
        except ValueError as e:
            return self.send_json({"error": str(e)}, 400)
        tmp = target + ".part"
        got = 0
        try:
            with open(tmp, "wb") as f:
                while got < n:
                    chunk = self.rfile.read(min(1 << 20, n - got))
                    if not chunk:
                        break
                    f.write(chunk)
                    got += len(chunk)
            if got != n:
                raise RuntimeError("上传中断（%d/%d 字节）" % (got, n))
            os.replace(tmp, target)
        except Exception as e:
            try:
                os.remove(tmp)
            except OSError:
                pass
            return self.send_json({"error": str(e)}, 400)
        return self.send_json({"ok": True, "path": target, "size": got})

    def handle_plugin_install(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0 or n > plugins.MAX_ZIP:
            return self.send_json({"error": "插件包为空或超过 %d MB" % (plugins.MAX_ZIP // (1024 * 1024))}, 400)
        tmp = os.path.join(tempfile.gettempdir(),
                           "dailykit-plugin-%d-%s.zip" % (int(time.time()), uuid.uuid4().hex[:6]))
        got = 0
        try:
            with open(tmp, "wb") as f:
                while got < n:
                    chunk = self.rfile.read(min(1 << 20, n - got))
                    if not chunk:
                        break
                    f.write(chunk)
                    got += len(chunk)
            if got != n:
                raise RuntimeError("上传中断（%d/%d 字节）" % (got, n))
            r = plugins.install_zip(tmp)
            return self.send_json(r, 200 if r.get("ok") else 400)
        except plugins.PluginError as e:
            return self.send_json({"error": str(e)}, e.code)
        except Exception as e:
            return self.send_json({"error": str(e)}, 400)
        finally:
            try:
                os.remove(tmp)
            except OSError:
                pass

    def handle_plugin_api(self, method, rest):
        pid, _, sub = rest.partition("/")
        params = dict(urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query))
        params = {k: v[0] for k, v in params.items()}
        if method == "POST":
            body = self.body_json()
            if isinstance(body, dict):
                params.update(body)
            params["body"] = body
        try:
            return self.send_json(plugins.dispatch(pid, method, "/" + sub, params))
        except plugins.PluginError as e:
            return self.send_json({"error": str(e), "plugin": pid}, e.code)

    def serve_file(self, path):
        if not os.path.isfile(path):
            self.send_json({"error": "文件不存在"}, 404)
            return
        size = os.path.getsize(path)
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        rng = self.headers.get("Range")
        start, end, code = 0, size - 1, 200
        if rng and rng.startswith("bytes="):
            try:
                s, _, e = rng[6:].partition("-")
                if s:
                    start = int(s)
                if e:
                    end = int(e)
                end = min(end, size - 1)
                if start > end:
                    start = 0
                code = 206
            except Exception:
                start, end, code = 0, size - 1, 200
        length = max(0, end - start + 1)
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        if code == 206:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
        self.end_headers()
        try:
            with open(path, "rb") as f:
                f.seek(start)
                left = length
                while left > 0:
                    chunk = f.read(min(262144, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

    # -- routing ------------------------------------------------------------
    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def route(self, method):
        u = urllib.parse.urlparse(self.path)
        path = u.path
        q = urllib.parse.parse_qs(u.query)
        q1 = {k: v[0] for k, v in q.items()}
        try:
            if method == "GET":
                if path == "/" or path == "/index.html":
                    return self.serve_file(os.path.join(WEB, "index.html"))
                if path.startswith("/web/"):
                    rel = urllib.parse.unquote(path[5:])
                    target = os.path.abspath(os.path.join(WEB, rel))
                    if not target.startswith(os.path.abspath(WEB)):
                        return self.send_json({"error": "forbidden"}, 403)
                    return self.serve_file(target)
                if path.startswith("/plugin/"):
                    rest = urllib.parse.unquote(path[len("/plugin/"):])
                    pid, _, rel = rest.partition("/")
                    target = plugins.static_path(pid, rel)
                    if not target:
                        return self.send_json({"error": "插件不存在或未启用"}, 404)
                    return self.serve_file(target)
                if path.startswith("/api/plugin/"):
                    return self.handle_plugin_api("GET", path[len("/api/plugin/"):])
                return self.get_api(path, q1)
            if path == "/api/plugins/install":
                return self.handle_plugin_install()
            if path.startswith("/api/plugin/"):
                return self.handle_plugin_api("POST", path[len("/api/plugin/"):])
            if path == "/api/upload":
                return self.handle_upload(q1)
            return self.post_api(path, self.body_json())
        except Exception as e:
            traceback.print_exc()
            try:
                self.send_json({"error": str(e)}, 500)
            except Exception:
                pass

    def get_api(self, path, q):
        if path == "/api/backup/export":
            p = build_backup_zip()
            size = os.path.getsize(p)
            name = "DailyKit-backup-%s.zip" % time.strftime("%Y%m%d")
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Disposition", 'attachment; filename="%s"' % name)
            self.send_header("Content-Length", str(size))
            self.end_headers()
            with open(p, "rb") as f:
                shutil.copyfileobj(f, self.wfile)
            try:
                os.remove(p)
            except OSError:
                pass
            return True
        if path == "/api/version":
            return self.send_json({"version": VERSION, "date": BUILD_DATE, "name": "日常工坊 DailyKit"})
        if path == "/api/health":
            return self.send_json({
                "ok": True,
                "ffmpeg": ffmpeg.available(),
                "ffmpegVersion": ffmpeg.version(),
                "python": sys.version.split()[0],
                "root": ROOT,
            })
        if path == "/api/state":
            cfg = store.load()
            return self.send_json({
                "version": VERSION, "buildDate": BUILD_DATE,
                "ui": cfg.get("ui"), "paths": cfg.get("paths"), "chains": cfg.get("chains"),
                "notes": cfg.get("notes"), "recent": cfg.get("recent"),
                "env": {
                    "root": ROOT, "outDir": cfg.get("paths", {}).get("outDir"),
                    "ffmpeg": ffmpeg.available(), "ffmpegVersion": ffmpeg.version(),
                    "python": sys.version.split()[0],
                    "videoExt": sorted(video_ops.VIDEO_EXT),
                    "home": os.path.expanduser("~"),
                },
            })
        if path == "/api/blocks/catalog":
            return self.send_json(capabilities.catalog())
        if path == "/api/apps":
            return self.send_json({"apps": launcher.discover_apps()})
        if path == "/api/plugins":
            return self.send_json({"plugins": plugins.list_plugins(), "dir": plugins.dir_path()})
        if path == "/api/plugins/blocks/get":
            try:
                r = plugins.read_blocks_plugin(q.get("id") or "")
                return self.send_json(dict({"ok": True}, **r))
            except plugins.PluginError as e:
                return self.send_json({"error": str(e)}, e.code)
        if path == "/api/plugins/blocks/data":
            try:
                return self.send_json({"ok": True,
                                       "data": plugins.blocks_data(q.get("id") or "")})
            except plugins.PluginError as e:
                return self.send_json({"error": str(e)}, e.code)
        if path == "/api/calendar":
            import datetime
            today = datetime.date.today()
            try:
                y = int(q.get("year") or today.year)
                m = int(q.get("month") or today.month)
            except ValueError:
                y, m = today.year, today.month
            y = max(1902, min(2099, y))
            m = max(1, min(12, m))
            return self.send_json({
                "year": y, "month": m,
                "yearTitle": lunar.year_title(y, m),
                "today": today.isoformat(),
                "cells": lunar.month_grid(y, m),
                "notes": daybook.cal_month(y, m),
            })
        if path == "/api/calendar/day":
            return self.send_json({"day": daybook.cal_day(q.get("date") or "")})
        if path == "/api/calendar/recur":
            try:
                year = int(q.get("year") or time.localtime().tm_year)
            except ValueError:
                year = time.localtime().tm_year
            return self.send_json({"year": year, "items": daybook.recur_year(year)})
        if path == "/api/tiers":
            return self.send_json(daybook.tiers_get())
        if path == "/api/autostart":
            return self.send_json(autostart_state())
        if path == "/api/projects":
            return self.send_json({"projects": projects.list_projects(q.get("kind") or None)})
        if path == "/api/project":
            doc = projects.load_project(q.get("id") or "")
            if not doc:
                return self.send_json({"error": "工程不存在"}, 404)
            return self.send_json(doc)
        if path == "/api/autoclick":
            st = autoclick.CLICKER.status()
            st["hotkey"] = autoclick.hotkey_state()
            return self.send_json(st)
        if path == "/api/fs/list":
            return self.send_json(list_dir(q.get("path") or "", q.get("filter") or "all"))
        if path == "/api/fs/stat":
            p = os.path.abspath((q.get("path") or "").strip().strip('"'))
            if os.path.isfile(p):
                st = os.stat(p)
                return self.send_json({"exists": True, "isFile": True, "size": st.st_size,
                                       "name": os.path.basename(p), "path": p})
            if os.path.isdir(p):
                return self.send_json({"exists": True, "isFile": False, "name": os.path.basename(p), "path": p})
            return self.send_json({"exists": False})
        if path == "/api/fs/drives":
            return self.send_json({"drives": list_drives()})
        if path == "/api/probe":
            p = q.get("path") or ""
            info = ffmpeg.probe(p)
            store.add_recent_video(info["path"])
            return self.send_json(info)
        if path == "/api/thumb":
            p = q.get("path") or ""
            t = float(q.get("t") or 0)
            width = int(q.get("w") or 560)
            out = _thumb_path(p, t, width)
            if not os.path.exists(out):
                ffmpeg.thumb(p, t, out, width=width)
            return self.serve_file(out)
        if path == "/api/media":
            return self.serve_file(q.get("path") or "")
        if path == "/api/jobs":
            with JOBS_LOCK:
                items = [j.to_dict() for j in JOBS.values()]
            return self.send_json({"jobs": list(reversed(items))})
        return self.send_json({"error": "未知接口 %s" % path}, 404)

    def post_api(self, path, body):
        if path == "/api/calendar/day":
            b = body or {}
            date = b.get("date") or ""
            if len(date) != 10:
                return self.send_json({"error": "日期格式不正确"}, 400)
            fields = {k: b[k] for k in ("note", "diary", "remind", "mood") if k in b}
            return self.send_json({"ok": True, "day": daybook.cal_set(date, fields)})
        if path == "/api/backup/import":
            return self.handle_backup_import()
        if path.startswith("/api/updates/") and personal_updates:
            if path == "/api/updates/scan":
                return self.send_json(personal_updates.scan())
            if path == "/api/updates/inbox":
                b = body or {}
                p = (b.get("path") or "").strip()
                if p:
                    cfg = store.load()
                    cfg.setdefault("updates", {})["inbox"] = p
                    store.save(cfg)
                return self.send_json({"ok": True, "paths": personal_updates.inbox_paths()})
        if path == "/api/calendar/recur":
            try:
                return self.send_json({"ok": True, "item": daybook.recur_save(body or {})})
            except Exception as e:
                return self.send_json({"error": str(e)}, 400)
        if path == "/api/calendar/recur/delete":
            return self.send_json({"ok": daybook.recur_delete((body or {}).get("id") or "")})
        if path == "/api/tiers":
            return self.send_json(daybook.tiers_save((body or {}).get("tiers") or []))
        if path == "/api/assets/import":
            try:
                b = body or {}
                return self.send_json({"ok": True, "path": daybook.import_asset(b.get("path"), b.get("kind") or "tier")})
            except Exception as e:
                return self.send_json({"error": str(e)}, 400)
        if path == "/api/tiers/import":
            try:
                return self.send_json({"ok": True, "path": daybook.import_image((body or {}).get("path"))})
            except Exception as e:
                return self.send_json({"error": str(e)}, 400)
        if path == "/api/autostart":
            return self.send_json(set_autostart(bool((body or {}).get("on"))))
        if path == "/api/plugins/blocks/save":
            if not self.require_local_json():
                return
            try:
                r = plugins.save_blocks_plugin(body or {})
                return self.send_json(dict({"ok": True}, **r))
            except plugins.PluginError as e:
                return self.send_json({"error": str(e)}, e.code)
        if path == "/api/plugins/blocks/data":
            if not self.require_local_json():
                return
            try:
                plugins.save_blocks_data((body or {}).get("id") or "", (body or {}).get("data") or {})
                return self.send_json({"ok": True})
            except plugins.PluginError as e:
                return self.send_json({"error": str(e)}, e.code)
        if path == "/api/projects":
            b = body or {}
            return self.send_json(projects.save_project(b))
        if path == "/api/projects/delete":
            b = body or {}
            if b.get("ids"):
                return self.send_json({"ok": True, "deleted": projects.delete_many(b.get("ids"))})
            return self.send_json({"ok": projects.delete_project(b.get("id") or "")})
        if path == "/api/projects/group":
            b = body or {}
            return self.send_json({"ok": True, "updated": projects.set_group(b.get("ids") or [], b.get("group") or "")})
        if path == "/api/autoclick":
            b = body or {}
            act = (b.get("action") or "").lower()
            if act == "start":
                return self.send_json(autoclick.CLICKER.start(b.get("interval") or 100,
                                                              b.get("button") or "left",
                                                              b.get("count") or 0))
            if act == "stop":
                return self.send_json(autoclick.CLICKER.stop())
            if act == "hotkey":
                r = autoclick.set_hotkey(b.get("key") or "F8", autoclick.CLICKER.stop)
                return self.send_json({"ok": r["ok"], "hotkey": r})
            return self.send_json({"ok": False, "error": "未知动作"})
        if path == "/api/open-main":
            url = "http://127.0.0.1:%d" % (PORT or 8765)
            threading.Thread(target=lambda: open_window(url), daemon=True).start()
            return self.send_json({"ok": True, "url": url})
        if path == "/api/ui":
            store.patch("ui", body or {})
            return self.send_json({"ok": True})
        if path == "/api/paths":
            store.patch("paths", body or {})
            return self.send_json({"ok": True})
        if path == "/api/notes":
            store.patch("notes", (body or {}).get("text", ""))
            return self.send_json({"ok": True})
        if path == "/api/chains":
            store.patch("chains", (body or {}).get("chains", []))
            return self.send_json({"ok": True})
        if path == "/api/jobs":
            p = body or {}
            job = create_job(p.get("type"), p.get("params") or {}, p.get("title"))
            return self.send_json(job.to_dict())
        if path == "/api/cancel":
            jid = (body or {}).get("id")
            with JOBS_LOCK:
                job = JOBS.get(jid)
            if job:
                job.cancel()
            return self.send_json({"ok": True})
        if path == "/api/plugins/enable":
            b = body or {}
            try:
                err = plugins.set_enabled(b.get("id") or "", bool(b.get("on")))
            except plugins.PluginError as e:
                return self.send_json({"error": str(e)}, e.code)
            return self.send_json({"ok": True, "error": err, "plugins": plugins.list_plugins()})
        if path == "/api/plugins/remove":
            try:
                plugins.remove((body or {}).get("id") or "")
            except plugins.PluginError as e:
                return self.send_json({"error": str(e)}, e.code)
            return self.send_json({"ok": True, "plugins": plugins.list_plugins()})
        if path == "/api/plugins/reload":
            n, errs = plugins.reload_all()
            return self.send_json({"ok": True, "loaded": n, "errors": errs, "plugins": plugins.list_plugins()})
        if path == "/api/plugins/sample":
            try:
                r = plugins.install_sample()
            except plugins.PluginError as e:
                return self.send_json({"error": str(e)}, e.code)
            return self.send_json({"ok": True, "id": r["id"], "error": r.get("error") or "",
                                   "plugins": plugins.list_plugins()})
        if path == "/api/reveal":
            p = (body or {}).get("path") or ""
            if os.path.isfile(p):
                subprocess.Popen('explorer /select,"%s"' % os.path.normpath(p))
            elif os.path.isdir(p):
                os.startfile(p)
            return self.send_json({"ok": True})
        if path == "/api/blocks/sys":
            b = body or {}
            ctype = (self.headers.get("Content-Type") or "").lower()
            origin = self.headers.get("Origin") or ""
            ok_origins = ("http://127.0.0.1:%d" % PORT, "http://localhost:%d" % PORT) if PORT else ()
            if not ctype.startswith("application/json"):
                return self.send_json({"ok": False, "error": "只接受 JSON 请求"}, 403)
            if origin and ok_origins and origin not in ok_origins:
                return self.send_json({"ok": False, "error": "拒绝跨站请求"}, 403)
            try:
                data = desktop.run(b.get("cmd") or "", b.get("args") or {})
            except desktop.DesktopError as e:
                return self.send_json({"ok": False, "error": str(e)})
            except Exception as e:
                traceback.print_exc()
                return self.send_json({"ok": False, "error": "电脑操作失败：%s" % e})
            return self.send_json({"ok": True, "data": data})
        if path == "/api/blocks/watch":
            b = body or {}
            ctype = (self.headers.get("Content-Type") or "").lower()
            origin = self.headers.get("Origin") or ""
            ok_origins = ("http://127.0.0.1:%d" % PORT, "http://localhost:%d" % PORT) if PORT else ()
            if not ctype.startswith("application/json"):
                return self.send_json({"ok": False, "error": "只接受 JSON 请求"}, 403)
            if origin and ok_origins and origin not in ok_origins:
                return self.send_json({"ok": False, "error": "拒绝跨站请求"}, 403)
            act = (b.get("action") or "poll").lower()
            if act == "arm":
                return self.send_json({"ok": True, "data": events.arm(b.get("triggers") or [])})
            if act == "off":
                return self.send_json({"ok": True, "data": events.disarm()})
            if act == "poll":
                return self.send_json({"ok": True, "data": events.poll()})
            return self.send_json({"ok": False, "error": "未知动作"})
        if path == "/api/open":
            p = (body or {}).get("path") or ""
            if os.path.exists(p):
                os.startfile(p)
            return self.send_json({"ok": True})
        return self.send_json({"error": "未知接口 %s" % path}, 404)


# --------------------------------------------------------------------------- boot
def pick_port(start=8765):
    for port in range(start, start + 40):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise RuntimeError("没有可用端口")


def open_window(url):
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Google\Chrome\Application\chrome.exe"),
    ]
    profile = os.path.join(DATA, "browser")
    for exe in candidates:
        if os.path.exists(exe):
            try:
                subprocess.Popen([exe, "--app=" + url, "--window-size=1380,900",
                                  "--user-data-dir=" + profile,
                                  "--no-first-run", "--no-default-browser-check"])
                return True
            except Exception:
                continue
    webbrowser.open(url)
    return False


def write_server_info(port, url):
    try:
        info = {"port": port, "pid": os.getpid(), "url": url, "at": time.time()}
        with open(os.path.join(DATA, "server.json"), "w", encoding="utf-8") as f:
            json.dump(info, f)
    except OSError:
        pass


# --------------------------------------------------------------------------- 数据备份
BACKUP_SKIP_FILES = {"server.json"}
BACKUP_SKIP_DIRS = {"thumbs", "__pycache__"}


def build_backup_zip():
    tmp = os.path.join(tempfile.gettempdir(), "dailykit-backup-%d.zip" % int(time.time()))
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as z:
        for root, dirs, names in os.walk(DATA):
            rel = os.path.relpath(root, DATA)
            dirs[:] = [d for d in dirs if d not in BACKUP_SKIP_DIRS]
            for n in names:
                if n in BACKUP_SKIP_FILES or n.endswith(".tmp") or n.endswith(".done"):
                    continue
                p = os.path.join(root, n)
                arc = os.path.join("data", n) if rel == "." else os.path.join("data", rel, n)
                try:
                    z.write(p, arc)
                except OSError:
                    pass
        z.writestr("backup.json", json.dumps({
            "version": VERSION, "at": time.time(), "date": time.strftime("%Y-%m-%d %H:%M:%S"),
        }, ensure_ascii=False))
    return tmp


def restore_backup(zip_path):
    """把备份 zip 里的 data/ 还原回 DATA，旧数据先复制一份到 _backup_<ts>。"""
    stamp = time.strftime("%Y%m%d-%H%M%S")
    old = os.path.join(ROOT, "_backup_" + stamp)
    try:
        shutil.copytree(DATA, old)
    except Exception as e:
        return {"ok": False, "error": "备份当前数据失败：%s" % e}
    try:
        with zipfile.ZipFile(zip_path) as z:
            names = [n for n in z.namelist() if n.replace("\\", "/").startswith("data/")]
            if not names:
                return {"ok": False, "error": "这个文件里没有 data 目录，可能不是备份包"}
            for n in names:
                rel = n.replace("\\", "/")[5:]
                if not rel or n.endswith("/"):
                    continue
                target = os.path.normpath(os.path.join(DATA, rel))
                if not target.startswith(os.path.normpath(DATA)):
                    continue
                os.makedirs(os.path.dirname(target), exist_ok=True)
                with z.open(n) as src, open(target, "wb") as dst:
                    shutil.copyfileobj(src, dst)
    except Exception as e:
        return {"ok": False, "error": "解压失败：%s" % e}
    store._cache = None
    try:
        plugins.load_all()
    except Exception:
        pass
    return {"ok": True, "restoredTo": DATA, "oldBackup": old, "files": len(names)}


def clear_server_info():
    try:
        os.remove(os.path.join(DATA, "server.json"))
    except OSError:
        pass


def main():
    global PORT
    port = pick_port()
    PORT = port
    url = "http://127.0.0.1:%d" % port
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    srv.daemon_threads = True
    write_server_info(port, url)
    import atexit
    atexit.register(clear_server_info)
    try:
        hk = autoclick.set_hotkey("F8", autoclick.CLICKER.stop)
        print("连点器停止热键: %s (%s)" % (hk["key"], "已注册" if hk["ok"] else "注册失败，可能被占用"), flush=True)
    except Exception as e:
        print("热键注册失败:", e, flush=True)
    if personal_updates:
        try:
            r = personal_updates.scan()
            if r["added"]:
                print("已从收件箱导入 %d 条日历更新" % r["added"], flush=True)
        except Exception as e:
            print("收件箱扫描失败:", e, flush=True)
        personal_updates.start_watcher()
    try:
        n, errs = plugins.load_all()
        print("插件已加载: %d 个%s" % (n, ("，失败 %d 个" % len(errs)) if errs else ""), flush=True)
        for pid, err in (errs or {}).items():
            print("  插件 %s 加载失败: %s" % (pid, err), flush=True)
    except Exception as e:
        print("插件初始化失败:", e, flush=True)
    print("DailyKit 已启动: %s" % url, flush=True)
    print("关闭此窗口即退出程序。")
    if "--no-open" not in sys.argv:
        threading.Timer(0.8, lambda: open_window(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()