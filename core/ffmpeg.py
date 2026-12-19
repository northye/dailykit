# -*- coding: utf-8 -*-
"""ffmpeg / ffprobe 封装。"""
import json
import os
import shutil
import subprocess
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BIN = os.path.join(ROOT, "bin")

CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0


def _find(name):
    exe = os.path.join(BIN, name + ".exe")
    if os.path.exists(exe):
        return exe
    found = shutil.which(name)
    return found or name


FFMPEG = _find("ffmpeg")
FFPROBE = _find("ffprobe")


def available():
    return os.path.exists(FFMPEG) or shutil.which("ffmpeg") is not None


def version():
    try:
        code, out, err = _run([FFMPEG, "-version"], timeout=15)
        return (out or err or "").splitlines()[0][:160]
    except Exception as e:
        return "不可用: %s" % e


def _run(args, timeout=None, cwd=None):
    proc = subprocess.Popen(
        args,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        stdin=subprocess.DEVNULL,
        cwd=cwd,
        creationflags=CREATE_NO_WINDOW,
        encoding="utf-8",
        errors="replace",
    )
    try:
        out, err = proc.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        proc.kill()
        out, err = proc.communicate()
        raise RuntimeError("命令超时")
    return proc.returncode, out, err


def _ratio(s):
    try:
        a, b = str(s).split("/")
        a, b = float(a), float(b)
        return round(a / b, 4) if b else 0.0
    except Exception:
        try:
            return round(float(s), 4)
        except Exception:
            return 0.0


def probe(path):
    path = os.path.abspath(path)
    if not os.path.isfile(path):
        raise FileNotFoundError("文件不存在: %s" % path)
    code, out, err = _run([FFPROBE, "-v", "error", "-print_format", "json",
                           "-show_format", "-show_streams", path], timeout=90)
    if code != 0:
        raise RuntimeError((err or "无法读取该媒体文件").strip()[:500])
    data = json.loads(out or "{}")
    fmt = data.get("format") or {}
    streams = data.get("streams") or []
    v = None
    for s in streams:
        if s.get("codec_type") == "video" and not (s.get("disposition") or {}).get("attached_pic"):
            v = s
            break
    audios = [s for s in streams if s.get("codec_type") == "audio"]
    a0 = audios[0] if audios else None
    duration = 0.0
    for src in (fmt.get("duration"), (v or {}).get("duration"), (a0 or {}).get("duration")):
        try:
            duration = float(src)
            if duration > 0:
                break
        except Exception:
            continue
    size = 0
    try:
        size = int(fmt.get("size") or os.path.getsize(path))
    except Exception:
        size = os.path.getsize(path)
    info = {
        "path": path,
        "name": os.path.basename(path),
        "dir": os.path.dirname(path),
        "size": size,
        "duration": round(duration, 3),
        "bitrate": int(float(fmt.get("bit_rate") or 0)),
        "format": fmt.get("format_name") or "",
        "hasAudio": a0 is not None,
        "audioChannels": int((a0 or {}).get("channels") or 0),
        "audioCodec": (a0 or {}).get("codec_name") or "",
        "sampleRate": int((a0 or {}).get("sample_rate") or 0),
        "streams": len(streams),
        "video": None,
    }
    if v:
        info["video"] = {
            "codec": v.get("codec_name") or "",
            "width": int(v.get("width") or 0),
            "height": int(v.get("height") or 0),
            "fps": _ratio(v.get("avg_frame_rate") or v.get("r_frame_rate")),
            "frames": int(v.get("nb_frames") or 0) if str(v.get("nb_frames") or "").isdigit() else 0,
            "pixFmt": v.get("pix_fmt") or "",
            "profile": v.get("profile") or "",
        }
    return info


def thumb(path, t, out_path, width=560):
    t = max(0.0, float(t))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    args = [FFMPEG, "-hide_banner", "-y", "-nostdin", "-ss", "%.3f" % t,
            "-i", path, "-frames:v", "1", "-vf", "scale=%d:-2" % width,
            "-q:v", "4", out_path]
    code, out, err = _run(args, timeout=90)
    if code != 0 or not os.path.exists(out_path):
        raise RuntimeError((err or "取帧失败").strip()[-400:])
    return out_path


def run_ffmpeg(args, ctx, duration=None, extra_inputs=None, cwd=None):
    """执行 ffmpeg，把进度回调给 ctx。ctx 需要 set_progress / log / proc / cancelled。"""
    cmd = [FFMPEG, "-hide_banner", "-y", "-nostdin",
           "-progress", "pipe:1", "-nostats"] + [str(a) for a in args]
    ctx.log("ffmpeg " + " ".join(("" if " " not in str(a) else '"%s"' % a) for a in args)[:1200])
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        stdin=subprocess.DEVNULL,
        cwd=cwd,
        creationflags=CREATE_NO_WINDOW,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
    )
    ctx.proc = proc
    tail = []

    def eat_err():
        try:
            for line in proc.stderr:
                line = line.rstrip()
                if line:
                    tail.append(line)
                    del tail[:-60]
        except Exception:
            pass

    th = threading.Thread(target=eat_err, daemon=True)
    th.start()
    try:
        for line in proc.stdout:
            line = line.strip()
            if not line or "=" not in line:
                continue
            k, _, v = line.partition("=")
            if k == "out_time_us" and duration:
                try:
                    sec = int(v) / 1_000_000.0
                    pct = max(0.0, min(99.9, sec / float(duration) * 100.0))
                    ctx.set_progress(pct)
                except Exception:
                    pass
            elif k == "speed":
                ctx.speed = v
            elif k == "progress" and v == "end":
                ctx.set_progress(100.0)
    finally:
        proc.wait()
        th.join(timeout=3)
        ctx.proc = None
    if ctx.cancelled:
        raise Cancelled("已取消")
    if proc.returncode != 0:
        raise RuntimeError(("\n".join(tail[-14:]) or "ffmpeg 执行失败")[-1600:])
    return True


class Cancelled(Exception):
    pass
