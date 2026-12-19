# -*- coding: utf-8 -*-
"""视频操作：音量、剪两段、帧位插入、时间轴导出（字幕 + 配乐）。"""
import os
import re
import uuid

from . import ffmpeg, store

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

VIDEO_EXT = {".mp4", ".mkv", ".mov", ".avi", ".flv", ".wmv", ".webm", ".m4v", ".ts", ".mpg", ".mpeg", ".3gp"}


def _f(x):
    return ("%.6f" % float(x)).rstrip("0").rstrip(".") or "0"


def _even(n):
    n = int(round(float(n or 0)))
    return n if n % 2 == 0 else n - 1


def _safe(stem):
    stem = re.sub(r'[\\/:*?"<>|\r\n\t]+', "_", stem).strip(" .")
    return (stem or "output")[:80]


def unique_path(folder, stem, ext):
    os.makedirs(folder, exist_ok=True)
    base = os.path.join(folder, _safe(stem))
    p = base + "." + ext.lstrip(".")
    i = 2
    while os.path.exists(p):
        p = "%s (%d).%s" % (base, i, ext.lstrip("."))
        i += 1
    return p


def out_folder(params, src):
    d = (params or {}).get("outDir") or ""
    if not d or not os.path.isdir(d):
        d = os.path.dirname(os.path.abspath(src))
        if not os.access(d, os.W_OK):
            d = store.default_out_dir()
    os.makedirs(d, exist_ok=True)
    return d


def best_container(info, requested):
    req = (requested or "auto").lstrip(".")
    if req and req != "auto":
        return req
    ext = os.path.splitext(info["path"])[1].lower().lstrip(".")
    vcodec = (info.get("video") or {}).get("codec") or ""
    if ext == "mkv":
        return "mkv"
    if vcodec in ("h264", "hevc") and ext in ("mp4", "mov", "m4v"):
        return "mp4"
    if vcodec in ("h264", "hevc"):
        return "mp4"
    if ext in ("mp4", "mov", "m4v"):
        return "mp4"
    return "mkv"


class Span(object):
    """把子任务的进度映射到父任务的一个区间。"""

    def __init__(self, ctx, lo, hi):
        self._c = ctx
        self.lo = float(lo)
        self.hi = float(hi)

    def set_progress(self, pct, msg=None):
        p = self.lo + (self.hi - self.lo) * max(0.0, min(100.0, float(pct))) / 100.0
        self._c.set_progress(p, msg)

    def log(self, s):
        self._c.log(s)

    @property
    def cancelled(self):
        return self._c.cancelled

    @property
    def proc(self):
        return self._c.proc

    @proc.setter
    def proc(self, v):
        self._c.proc = v

    @property
    def speed(self):
        return getattr(self._c, "speed", "")

    @speed.setter
    def speed(self, v):
        try:
            self._c.speed = v
        except Exception:
            pass


def volume(ctx, p):
    src = p.get("input")
    if not src or not os.path.isfile(src):
        raise RuntimeError("请先选择视频文件")
    info = ffmpeg.probe(src)
    if not info["hasAudio"]:
        raise RuntimeError("这个文件没有音轨，无法调整音量")
    mode = p.get("mode") or "gain"
    if mode == "normalize":
        af = "loudnorm=I=%s:TP=-1.5:LRA=11" % (p.get("targetLufs") or -16)
        label = "响度标准化"
    elif mode == "mute":
        af = "volume=0"
        label = "静音"
    else:
        gain = float(p.get("gainDb") or 0)
        af = "volume=%sdB" % _f(gain) if gain >= 0 else "volume=-%sdB" % _f(abs(gain))
        label = "音量 %+.1f dB" % gain
    ext = best_container(info, p.get("format"))
    folder = out_folder(p, src)
    stem = "%s_%s" % (os.path.splitext(info["name"])[0], label.replace(" ", "").replace("+", "加").replace("-", "减").replace(".", "_"))
    out = unique_path(folder, stem, ext)
    ctx.log("输出: " + out)
    args = ["-i", src, "-map", "0:v:0?", "-map", "0:a:0", "-c:v", "copy",
            "-af", af, "-c:a", "aac", "-b:a", "192k", "-map_metadata", "0"]
    if ext in ("mp4", "mov", "m4v"):
        args += ["-movflags", "+faststart"]
    args.append(out)
    ffmpeg.run_ffmpeg(args, ctx, duration=info["duration"])
    return [out]


def _accept(path, expect, need_video):
    try:
        info = ffmpeg.probe(path)
    except Exception:
        return False
    if need_video and not info.get("video"):
        return False
    if abs(float(info.get("duration") or 0) - expect) > 1.25:
        return False
    return True


def split(ctx, p):
    src = p.get("input")
    if not src or not os.path.isfile(src):
        raise RuntimeError("请先选择视频文件")
    info = ffmpeg.probe(src)
    dur = info["duration"]
    if dur <= 0.2:
        raise RuntimeError("视频时长太短，无法切分")
    t = float(p.get("time") or 0)
    t = max(0.05, min(dur - 0.05, t))
    mode = p.get("mode") or "fast"
    ext = best_container(info, p.get("format"))
    folder = out_folder(p, src)
    stem = os.path.splitext(info["name"])[0]
    out1 = unique_path(folder, "%s_1" % stem, ext)
    out2 = unique_path(folder, "%s_2" % stem, ext)
    need_video = bool(info.get("video"))
    ctx.log("切点 %.3fs / 共 %.3fs，模式: %s" % (t, dur, "快速(无损)" if mode == "fast" else "精准(重编码)"))
    maps = ["-map", "0:v:0?", "-map", "0:a:0?"]
    enc = maps + ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                  "-c:a", "aac", "-b:a", "192k"]
    if ext in ("mp4", "mov", "m4v"):
        enc += ["-movflags", "+faststart"]

    def accurate(start, out, span, length):
        args = (["-i", src, "-t", _f(length)] if start <= 0 else ["-ss", _f(start), "-i", src]) + enc + [out]
        ffmpeg.run_ffmpeg(args, span, duration=length)

    def fast(start, out, span, length):
        if start <= 0:
            args = ["-i", src, "-t", _f(length)] + maps + ["-c", "copy", "-avoid_negative_ts", "make_zero", out]
        else:
            args = ["-ss", _f(start), "-i", src] + maps + ["-c", "copy", "-avoid_negative_ts", "make_zero", out]
        ffmpeg.run_ffmpeg(args, span, duration=length)

    def one(start, out, span, length):
        if mode != "fast":
            accurate(start, out, span, length)
            return
        try:
            fast(start, out, span, length)
        except Exception as e:
            ctx.log("快速切割失败: %s" % e)
        if _accept(out, length, need_video):
            return
        ctx.log("关键帧间隔过大，这一段改为重新编码以保证准确")
        if os.path.exists(out):
            try:
                os.remove(out)
            except OSError:
                pass
        accurate(start, out, span, length)

    one(0, out1, Span(ctx, 0, 46), t)
    ctx.set_progress(46, "第一段完成")
    one(t, out2, Span(ctx, 46, 100), max(0.1, dur - t))
    if not _accept(out1, t, need_video) or not _accept(out2, max(0.1, dur - t), need_video):
        raise RuntimeError("切割结果校验未通过，请尝试「精准」模式")
    return [out1, out2]


def insert(ctx, p):
    src = p.get("input")
    ins = p.get("insert")
    if not src or not os.path.isfile(src):
        raise RuntimeError("请先选择主视频")
    if not ins or not os.path.isfile(ins):
        raise RuntimeError("请选择要插入的视频")
    ia = ffmpeg.probe(src)
    ib = ffmpeg.probe(ins)
    if not ia["video"]:
        raise RuntimeError("主视频没有视频轨")
    if not ib["video"]:
        raise RuntimeError("插入的视频没有视频轨")
    durA, durB = ia["duration"], ib["duration"]
    t = float(p.get("time") or 0)
    t = max(0.0, min(durA, t))
    W = _even(ia["video"]["width"] or 1920)
    H = _even(ia["video"]["height"] or 1080)
    fps = ia["video"]["fps"] or 30.0
    if fps <= 0:
        fps = 30.0
    folder = out_folder(p, src)
    stem = "%s_插入" % os.path.splitext(ia["name"])[0]
    out = unique_path(folder, stem, "mp4")

    segs = []
    if t > 0.05:
        segs.append((0, 0.0, t, ia))
    segs.append((1, 0.0, durB, ib))
    if durA - t > 0.05:
        segs.append((0, t, durA, ia))

    parts = []
    for i, (idx, s, e, info) in enumerate(segs):
        d = max(0.04, e - s)
        scale = ("scale=%d:%d:force_original_aspect_ratio=decrease,"
                 "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1") % (W, H, W, H)
        parts.append("[%d:v]trim=start=%s:end=%s,fps=%s,%s,setpts=PTS-STARTPTS[v%d]" % (idx, _f(s), _f(e), _f(fps), scale, i))
        if info["hasAudio"] and info["audioChannels"] > 0:
            parts.append("[%d:a]atrim=start=%s:end=%s,asetpts=PTS-STARTPTS,"
                         "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a%d]" % (idx, _f(s), _f(e), i))
        else:
            parts.append("aevalsrc=0:d=%s:s=48000:c=stereo[a%d]" % (_f(d), i))
    head = ";".join(parts)
    concat_in = "".join("[v%d][a%d]" % (i, i) for i in range(len(segs)))
    graph = head + ";" + concat_in + "concat=n=%d:v=1:a=1[vout][aout]" % len(segs)

    ctx.log("插入点 %.3fs，插入片段 %.2fs，总长约 %.2fs" % (t, durB, durA + durB))
    args = ["-i", src, "-i", ins, "-filter_complex", graph,
            "-map", "[vout]", "-map", "[aout]",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out]
    ffmpeg.run_ffmpeg(args, ctx, duration=durA + durB)
    return [out]


def _ass_time(t):
    t = max(0.0, float(t))
    h = int(t // 3600)
    m = int((t % 3600) // 60)
    s = t % 60
    return "%d:%02d:%05.2f" % (h, m, s)


def _ass_text(text):
    t = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    t = t.replace("{", "（").replace("}", "）")
    return t.replace("\n", "\\N")


def _build_ass(clips, w, h, font="Microsoft YaHei", size=None, color="#FFFFFF", outline=3, pos="bottom"):
    size = int(size or max(24, h / 18.0))
    # ASS 颜色是 &HAABBGGRR
    c = color.lstrip("#")
    if len(c) == 6:
        r, g, b = c[0:2], c[2:4], c[4:6]
        primary = "&H00%s%s%s" % (b, g, r)
    else:
        primary = "&H00FFFFFF"
    align = {"bottom": 2, "top": 8, "middle": 5}.get(pos, 2)
    lines = [
        "[Script Info]",
        "ScriptType: v4.00+",
        "PlayResX: %d" % int(w),
        "PlayResY: %d" % int(h),
        "WrapStyle: 2",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: Default,%s,%d,%s,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,%d,0,%d,40,40,%d,1"
        % (font, size, primary, int(outline), align, max(20, int(h * 0.05))),
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for c_ in clips:
        st = max(0.0, float(c_.get("start") or 0))
        en = float(c_.get("end") or (st + 2))
        if en <= st:
            en = st + 1
        lines.append("Dialogue: 0,%s,%s,Default,,0,0,0,,%s" % (_ass_time(st), _ass_time(en), _ass_text(c_.get("text"))))
    return "\n".join(lines) + "\n"


def export_timeline(ctx, p):
    src = p.get("input")
    if not src or not os.path.isfile(src):
        raise RuntimeError("请先选择视频文件")
    info = ffmpeg.probe(src)
    vid = info.get("video") or {}
    w = _even(vid.get("width") or 1920)
    h = _even(vid.get("height") or 1080)
    fps = vid.get("fps") or 30.0
    if fps <= 0:
        fps = 30.0
    dur = info["duration"]

    segs = [(src, dur, info)]
    for v in (p.get("videos") or []):
        path = v.get("path") or ""
        if not path or not os.path.isfile(path):
            continue
        try:
            vi = ffmpeg.probe(path)
        except Exception:
            continue
        segs.append((path, vi["duration"], vi))
    total = sum(s[1] for s in segs)

    clips = [c for c in (p.get("clips") or []) if str(c.get("text") or "").strip()]
    audios = [a for a in (p.get("audios") or []) if a.get("path") and os.path.isfile(a["path"])]
    folder = out_folder(p, src)
    out = unique_path(folder, "%s_成片" % os.path.splitext(info["name"])[0], "mp4")
    tmp = os.path.join(ROOT, "data", "tmp")
    os.makedirs(tmp, exist_ok=True)
    ass_name = "subs_%s.ass" % uuid.uuid4().hex[:8]
    ass_path = os.path.join(tmp, ass_name)
    with open(ass_path, "w", encoding="utf-8-sig") as f:
        f.write(_build_ass(clips, w, h,
                           size=p.get("fontSize"), color=p.get("color") or "#FFFFFF",
                           outline=int(p.get("outline") or 3), pos=p.get("pos") or "bottom"))
    ctx.log("拼接 %d 段（总 %.1fs），字幕 %d 条，配乐 %d 段" % (len(segs), total, len(clips), len(audios)))

    args = []
    for s in segs:
        args += ["-i", s[0]]
    n_vid = len(segs)
    for a in audios:
        args += ["-i", a["path"]]

    graph = []
    chain_v = []
    chain_a = []
    for i, (path, d, inf) in enumerate(segs):
        graph.append("[%d:v]fps=%s,scale=%d:%d:force_original_aspect_ratio=decrease,"
                     "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,setpts=PTS-STARTPTS[v%d]"
                     % (i, _f(fps), w, h, w, h, i))
        if inf.get("hasAudio") and inf.get("audioChannels"):
            graph.append("[%d:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                         "asetpts=PTS-STARTPTS[a%d]" % (i, i))
        else:
            graph.append("aevalsrc=0:d=%s:s=48000:c=stereo[a%d]" % (_f(max(0.2, d)), i))
        chain_v.append("[v%d]" % i)
        chain_a.append("[a%d]" % i)
    if n_vid > 1:
        pairs = "".join("[v%d][a%d]" % (i, i) for i in range(n_vid))
        graph.append("%sconcat=n=%d:v=1:a=1[vc][ac]" % (pairs, n_vid))
    else:
        graph.append("[v0]null[vc]")
        graph.append("[a0]anull[ac]")

    graph.append("[vc]ass=%s[vout]" % ass_name)

    mixes = ["[ac]"]
    for j, a in enumerate(audios):
        idx = n_vid + j
        ms = int(max(0.0, float(a.get("at") or 0)) * 1000)
        vol = max(0.0, min(4.0, float(a.get("volume") or 1.0)))
        graph.append("[%d:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                     "volume=%s,adelay=%d|%d[m%d]" % (idx, _f(vol), ms, ms, j))
        mixes.append("[m%d]" % j)
    if len(mixes) > 1:
        graph.append("%samix=inputs=%d:duration=first:dropout_transition=0,alimiter=limit=0.95[aout]"
                     % ("".join(mixes), len(mixes)))
    else:
        graph.append("[ac]anull[aout]")

    args += ["-filter_complex", ";".join(graph), "-map", "[vout]", "-map", "[aout]",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out]
    try:
        ffmpeg.run_ffmpeg(args, ctx, duration=total, cwd=tmp)
    finally:
        try:
            os.remove(ass_path)
        except OSError:
            pass
    return [out]


def export_frame(ctx, p):
    src = p.get("input")
    if not src or not os.path.isfile(src):
        raise RuntimeError("请先选择视频文件")
    t = float(p.get("time") or 0)
    folder = out_folder(p, src)
    out = unique_path(folder, "%s_帧%s" % (os.path.splitext(os.path.basename(src))[0], _f(t).replace(".", "_")), "png")
    ffmpeg.thumb(src, t, out, width=4096)
    return [out]
